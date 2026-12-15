// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Torn Disk
// Author:  patternflow-lab
// Lineage: original, pattern round 458; Lense-Thirring precession (Josef Lense and Hans Thirring, 1918), a tilted disk tearing round a spinning black hole (Chris Nixon, Andrew King, Daniel Price and others, 2012), Bardeen-Petterson alignment (James Bardeen and Jacobus Petterson, 1975), the shadow's flattened side after James Bardeen (1973) drawn as a circle with a cut, and the bent far side after Andrei Beloborodov's approximation of light bending (2002), all from memory
// Twin:    incoming/pattern-study/patterns/torn-disk.js (the JavaScript is the source of truth)
//
// The device's copy of Torn Disk, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step turns nine rings: each ring's plane is two angles, and the
// spinning space, its neighbours' pull and the settling into the hole's
// equator each add a few multiplies to them; then each pair of neighbours is
// checked for tearing with three sine reads. A frame draws every point of
// every ring, 2,157 of them: two sine reads and six multiplies place it
// on its tipped ring, one sine-root table read bends its light round the hole,
// a divide puts it on the screen and one more divide gives its rush toward
// you. Points behind the shadow are dropped. The shadow's edge is 256 more
// points. Each point's light goes to the four LEDs round it in a light plane
// and a light-times-warmth plane. The planes are halved each frame instead of
// cleared, so a point leaves a short trail along its orbit for the cost of the
// clear. Each lit LED then divides the two for its warmth and goes through one
// tone table and the warmth ramp. The first
// update runs a minute of turning before the first frame. The points (9 KB)
// and the two planes (64 KB) are allocated once in setup(), which also builds
// every table.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TornDisk {
const char* NAME = "Torn Disk";
const char* const KNOB_LABELS[4] = {"Tilt", "Spin", "Misalign", "Hold"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int NR = 9;              // rings, inside out
constexpr int32_t TICK = 33333;    // microseconds a step
constexpr int32_t PRE = 1800;      // steps run before the first frame, a minute
constexpr int32_t CRASH = 45;      // steps a torn ring takes to fall in
constexpr int32_t DEAD = 24;       // steps its place stays empty
constexpr int32_t FADE = 150;      // steps fresh gas takes to light up
constexpr int32_t CX8 = 32 << 8;   // the hole on the panel, 256ths of an LED
constexpr int32_t CY8 = 64 << 8;
constexpr int32_t SC = 461;        // LEDs to one gravitational radius, 1.8, as Q8
constexpr int32_t HALF = 1 << 19;  // half a turn, in 2^20ths of a turn
constexpr int32_t TURN = 1 << 20;
constexpr int32_t COSTEAR = 12911;  // two rings tear past 38 degrees apart, its cosine in Q14
constexpr int NTAB = 273;           // radius tables, eighths of a gravitational radius from 0 to 34
constexpr int32_t FLOOR = 40;
constexpr int NPMAX = 2176;         // room for every point, 2,157 of them

float tiltK = 0.0f, spinK = 1.0f, misalignK = 0.0f, holdK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t SQ1M[4097];
static uint16_t G2[NTAB];
static uint16_t IG[NTAB];
static uint16_t BT[NTAB];
static uint16_t GS[NTAB];
static uint16_t EM[NTAB];
static uint8_t TK[NTAB];
static int32_t WO[NTAB];
static int32_t PR[NTAB];
static int32_t NP[NR];
static int32_t P0[NR + 1];
static int32_t RN[NR];
static uint8_t RR[256];
static uint8_t RG[256];
static uint8_t RB[256];
static uint8_t TONE[4096];

static int32_t om[NR];  // where each ring's plane crosses the hole's equator, 2^20ths of a turn
static int32_t db[NR];  // how far each ring's tip differs from the feeding plane's, 2^20ths of a turn
static int32_t uu[NR];  // how far round its orbit each ring has gone, 2^24ths of a turn
static int32_t cr[NR];  // steps since the ring tore, 0 if it has not
static int32_t fd[NR];  // steps since fresh gas filled the ring, up to FADE
static int32_t nom[NR];
static int32_t ndb[NR];
static uint16_t* off = nullptr;  // each point's place round its ring, 2^16ths of a turn
static uint8_t* wt = nullptr;    // and how bright it is
static int8_t* dr = nullptr;     // and how far in or out of the ring it sits, 4096ths of the ring's radius
static uint32_t* L = nullptr;    // light
static uint32_t* TM = nullptr;   // light times warmth

static int32_t flare = 0;  // the light of falling gas, kept for the shadow's edge
static int32_t npt = 0;
static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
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
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// division rounding down, as the JavaScript's Math.floor does for a negative share
static inline int64_t fdiv(int64_t a, int64_t b) {
  int64_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}
static inline int32_t wrap(int32_t x) { return ((x + HALF) & (TURN - 1)) - HALF; }

static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x *= 2;
  int64_t lo = x / 2;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static bool ready() { return off && wt && dr && L && TM; }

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
  for (int32_t i = 0; i <= 4096; i++) SQ1M[i] = (uint16_t)(isqrt(16777216 - (int64_t)i * i) * 4);
  for (int32_t i = 0; i < NTAB; i++) {
    const int64_t r8 = imax(i * 32, 576);
    G2[i] = (uint16_t)imax(1024, (int32_t)(16384 - 8388608 / r8));
    IG[i] = (uint16_t)imin(65535, (int32_t)(268435456 / isqrt((int64_t)G2[i] * 16384)));
    BT[i] = (uint16_t)imin(11469, (int32_t)(262144 / isqrt(imax(1, (int32_t)(r8 - 512)))));
    GS[i] = (uint16_t)imax(4096, (int32_t)isqrt(imax(0, (int32_t)(268435456 - 206158430208LL / r8))));
    const int64_t x16 = (65536LL * 1664) / r8;  // 6.5/r in Q16
    const int64_t s1 = isqrt(x16 * 65536);      // its square root, Q16
    const int64_t s2 = isqrt(s1 * 65536);       // its fourth root, Q16
    EM[i] = (uint16_t)imin(2048, (int32_t)((640 * x16) / 65536));
    TK[i] = (uint8_t)imin(255, (int32_t)((200 * ((s1 * s2) / 65536)) / 65536));
    WO[i] = (int32_t)((223696 * ((x16 * s1) / 65536)) / 65536);
    const int64_t x3 = (((x16 * x16) / 65536) * x16) / 65536;
    PR[i] = (int32_t)((699 * x3) / 65536);
  }
  {
    int32_t r = 1664;
    P0[0] = 0;
    for (int k = 0; k < NR; k++) {
      NP[k] = (r * 16) >> 8;
      P0[k + 1] = P0[k] + NP[k];
      RN[k] = r;
      r = (r * 6) / 5;
    }
    npt = P0[NR];
  }
  {
    static const int16_t st[5][4] = {
        {0, 255, 30, 10}, {70, 255, 84, 20}, {140, 255, 156, 56}, {200, 255, 220, 160}, {255, 210, 224, 255},
    };
    for (int k = 0; k < 4; k++) {
      const int16_t* a = st[k];
      const int16_t* b = st[k + 1];
      for (int t = a[0]; t <= b[0]; t++) {
        const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
        RR[t] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
        RG[t] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
        RB[t] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
      }
    }
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i ? 22 + (i * 226) / (i + 300) : 0);
  if (!off) {
    off = (uint16_t*)PFMem::alloc(NPMAX * sizeof(uint16_t));
    wt = (uint8_t*)PFMem::alloc(NPMAX);
    dr = (int8_t*)PFMem::alloc(NPMAX);
    L = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
    TM = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
  }
  if (L && TM)
    for (int o = 0; o < NPIX; o++) {
      L[o] = 0;
      TM[o] = 0;
    }
  for (int k = 0; k < NR; k++) {
    om[k] = 0;
    db[k] = 0;
    uu[k] = 0;
    cr[k] = 0;
    fd[k] = 0;
  }
  flare = 0;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(tiltK * 4096.0f)));
  k2V = imax(0, imin(4096, PFMath::ifloor(spinK * 4096.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(misalignK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(holdK * 4096.0f)));
}

// fresh gas round ring k: four to seven knots on an even ring, and every point up to a sixtieth of the radius in or out
static void knots(int k) {
  const int32_t nk = 4 + (int32_t)(nextR() & 3);
  int32_t c[7] = {0, 0, 0, 0, 0, 0, 0};
  int32_t s[7] = {0, 0, 0, 0, 0, 0, 0};
  for (int j = 0; j < nk; j++) {
    const uint32_t v = nextR();
    c[j] = (int32_t)(v & 65535);
    s[j] = 2500 + (int32_t)((v >> 16) & 4095);
  }
  for (int32_t p = P0[k]; p < P0[k + 1]; p++) {
    const uint32_t v = nextR();
    const int32_t o = (int32_t)(v & 65535);
    off[p] = (uint16_t)o;
    int32_t x = 90 + (int32_t)((v >> 16) & 31);
    for (int j = 0; j < nk; j++) {
      int32_t e = (o - c[j]) & 65535;
      if (e > 32768) e = 65536 - e;
      if (e < s[j]) x += 150 - (e * 150) / s[j];
    }
    wt[p] = (uint8_t)imin(255, x);
    dr[p] = (int8_t)((int32_t)((v >> 21) & 127) - 64);
  }
}

// a ring's radius now, 256ths of M: the rings stand a fifth further out each from 6.5 M to 28 M, the inner ones come
// in as the hole spins up, the innermost to 4 M, and a torn ring falls toward 2.2 M
static int32_t radius(int k) {
  const int32_t a = (k2V * 4088) >> 12;
  int32_t r = (RN[k] * (NR - 1) - ((384 * a) >> 12) * (NR - 1 - k)) / (NR - 1);
  const int32_t c = cr[k];
  if (c > 0 && c <= CRASH) r -= ((r - 563) * c * c) / (CRASH * CRASH);
  return r;
}

static void step() {
  const int32_t a = (k2V * 4088) >> 12;  // spin, Q12
  const int32_t hold = k4V;
  const int32_t b0 = 101941 + ((131072 * k3V) >> 12);  // the feeding plane's tip, 35 to 80 degrees
  // how strongly a ring pulls on its neighbours and how fast the inner ones settle into the hole's equator
  const int32_t cp = (2185 * ((hold * hold) >> 12)) >> 12;  // Q16 a step
  for (int k = 0; k < NR; k++) {
    const int32_t r8 = radius(k);
    const int32_t ri = imin(NTAB - 1, r8 >> 5);
    const int32_t pr = (PR[ri] * a) >> 12;
    int32_t o = om[k] + pr;
    int32_t d = db[k];
    if (cp > 0) {
      const int32_t oi = k > 0 ? om[k - 1] : om[k];
      const int32_t di = k > 0 ? db[k - 1] : db[k];
      const int32_t oo = k < NR - 1 ? om[k + 1] : 0;
      const int32_t dd = k < NR - 1 ? db[k + 1] : 0;
      o += (int32_t)fdiv((int64_t)cp * (wrap(oi - om[k]) + wrap(oo - om[k])), 65536);
      d += (int32_t)fdiv((int64_t)cp * (di + dd - 2 * db[k]), 65536);
      // the spinning space and the gas's stiffness together lay the ring into the hole's equator
      const int32_t al = imin(16384, ((pr * ((hold * hold) >> 12)) >> 12) * 6);
      d -= (int32_t)fdiv((int64_t)(b0 + d) * al, 65536);
    }
    nom[k] = o & (TURN - 1);
    ndb[k] = imax(-b0, imin(HALF - b0, d));
  }
  for (int k = 0; k < NR; k++) {
    om[k] = nom[k];
    db[k] = ndb[k];
  }
  // tearing: two live neighbours whose planes are more than 38 degrees apart cancel each other's gas and the inner
  // one falls in. The outermost ring tears against the feeding plane itself
  for (int k = 0; k < NR; k++) {
    if (cr[k] || fd[k] < FADE) continue;
    if (k < NR - 1 && (cr[k + 1] || fd[k + 1] < 40)) continue;
    const int32_t bA = ((b0 + db[k]) >> 8) & 4095;
    const int32_t bB = ((b0 + (k < NR - 1 ? db[k + 1] : 0)) >> 8) & 4095;
    const int32_t dO = ((om[k] - (k < NR - 1 ? om[k + 1] : 0)) >> 8) & 4095;
    const int32_t c = ((SIN[(bA + 1024) & 4095] * SIN[(bB + 1024) & 4095]) >> 14) +
                      ((((SIN[bA] * SIN[bB]) >> 14) * SIN[(dO + 1024) & 4095]) >> 14);
    if (c < COSTEAR) cr[k] = 1;
  }
  for (int k = 0; k < NR; k++) {
    const int32_t c = cr[k];
    if (c > 0) {
      if (c <= CRASH) flare += 6 * c;
      cr[k] = c + 1;
      if (c + 1 > CRASH + DEAD) {
        // fresh gas from outside fills the place in the outer ring's plane
        cr[k] = 0;
        fd[k] = 0;
        om[k] = k < NR - 1 ? om[k + 1] : 0;
        db[k] = k < NR - 1 ? db[k + 1] : 0;
        knots(k);
      }
    } else if (fd[k] < FADE)
      fd[k]++;
    const int32_t ri = imin(NTAB - 1, radius(k) >> 5);
    uu[k] = (uu[k] + WO[ri]) & 16777215;
  }
  flare -= flare >> 4;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tiltK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &spinK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &misalignK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &holdK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    for (int k = 0; k < NR; k++) {
      uu[k] = (int32_t)(nextR() & 16777215);
      fd[k] = FADE;
      knots(k);
    }
    // a minute of turning before the first frame, so the panel opens on a disk already torn
    for (int32_t k = 0; k < PRE; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// add light v of warmth t at (x, y) in 256ths of an LED to the four LEDs round it
static void splat(int32_t x, int32_t y, int32_t v, int32_t t) {
  const int32_t u = x - 128;
  const int32_t w = y - 128;
  const int32_t ix = u >> 8;
  const int32_t iy = w >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const int32_t fx = u & 255;
  const int32_t fy = w & 255;
  const int32_t a = (v * (256 - fy)) >> 8;
  const int32_t c = (v * fy) >> 8;
  if (iy >= 0) {
    const int32_t o = iy * W + ix;
    if (ix >= 0) {
      const int32_t e = (a * (256 - fx)) >> 8;
      L[o] += (uint32_t)e;
      TM[o] += (uint32_t)(e * t);
    }
    if (ix + 1 < W) {
      const int32_t e = (a * fx) >> 8;
      L[o + 1] += (uint32_t)e;
      TM[o + 1] += (uint32_t)(e * t);
    }
  }
  if (iy + 1 < H) {
    const int32_t o = (iy + 1) * W + ix;
    if (ix >= 0) {
      const int32_t e = (c * (256 - fx)) >> 8;
      L[o] += (uint32_t)e;
      TM[o] += (uint32_t)(e * t);
    }
    if (ix + 1 < W) {
      const int32_t e = (c * fx) >> 8;
      L[o + 1] += (uint32_t)e;
      TM[o + 1] += (uint32_t)(e * t);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // half the last frame's light stays, a short trail behind each point along its orbit
  for (int o = 0; o < NPIX; o++) {
    L[o] >>= 1;
    TM[o] >>= 1;
  }
  const int32_t a = (k2V * 4088) >> 12;
  const int32_t b0 = 101941 + ((131072 * k3V) >> 12);
  // you look from Tilt's angle off the feeding plane's axis, tipped away from the hole's axis, so the hole's axis is
  // g off your line of sight; the screen's up is the line where the feeding plane meets the hole's equator
  const int32_t ti = 151462 + ((110682 * k1V) >> 12);
  const int32_t gi = ((ti + b0) >> 8) & 4095;
  const int32_t sg = SIN[gi];
  const int32_t cg = SIN[(gi + 1024) & 4095];
  // the shadow: a circle of 5.2 M pushed toward the side going away from you and cut flat on the side coming toward
  // you, both by the spin and by how far across you see the hole's axis
  const int32_t so = iabs(sg);
  const int32_t a2 = (a * a) >> 12;
  const int32_t a3 = (a2 * a) >> 12;
  const int32_t csh = ((((461 * a) >> 12) + ((179 * a3) >> 12)) * so) >> 14;
  const int32_t rsh = 1330 - ((((90 * a2) >> 12) * so) >> 14);
  const int32_t cut = 1330 - (((((308 * a) >> 12) + ((510 * a2) >> 12)) * so) >> 14);
  const int32_t ey = sg > 0 ? -1 : 1;  // the side coming toward you, on the screen's up-down
  const int32_t cyc = -ey * csh;       // the circle's centre
  const int64_t rsh2 = (int64_t)rsh * rsh;
  int32_t inner = 0;
  for (int k = 0; k < NR; k++) {
    const int32_t c = cr[k];
    if (c > CRASH) continue;
    const int32_t r8 = radius(k);
    const int32_t ri = imin(NTAB - 1, r8 >> 5);
    const int32_t be = ((b0 + db[k]) >> 8) & 4095;
    const int32_t oi = (om[k] >> 8) & 4095;
    const int32_t sb = SIN[be];
    const int32_t cb = SIN[(be + 1024) & 4095];
    const int32_t sO = SIN[oi];
    const int32_t cO = SIN[(oi + 1024) & 4095];
    // the ring's two axes against the screen's right, up and toward you
    const int32_t b1R = -((sO * cg) >> 14);
    const int32_t b1U = cO;
    const int32_t b1O = -((sO * sg) >> 14);
    const int32_t cbc = (cb * cO) >> 14;
    const int32_t b2R = -((cbc * cg) >> 14) - ((sb * sg) >> 14);
    const int32_t b2U = -((cb * sO) >> 14);
    const int32_t b2O = -((cbc * sg) >> 14) + ((sb * cg) >> 14);
    // light from the ring: fresh gas brightens, falling gas heats up
    int32_t lk = EM[ri];
    if (fd[k] < FADE) lk = (lk * fd[k]) / FADE;
    if (c > 0) lk += (lk * c * 3) / CRASH;
    if (k < 3) inner += lk;
    const int32_t g2 = G2[ri];
    const int32_t ig = IG[ri];
    const int32_t bt = BT[ri];
    const int32_t gs = GS[ri];
    const int32_t tk = TK[ri];
    const int32_t u = uu[k] >> 8;  // 2^16ths of a turn
    for (int32_t p = P0[k]; p < P0[k + 1]; p++) {
      const int32_t ph = ((u + off[p]) & 65535) >> 4;
      const int32_t su = SIN[ph];
      const int32_t cu = SIN[(ph + 1024) & 4095];
      const int32_t rp = r8 + ((r8 * dr[p]) >> 12);
      const int32_t xu = (cu * b1R + su * b2R) >> 14;
      const int32_t yu = (cu * b1U + su * b2U) >> 14;
      const int32_t co = (cu * b1O + su * b2O) >> 14;  // the cosine between where it is and you
      const int32_t cv = (cu * b2O - su * b1O) >> 14;  // and between where it goes and you
      // bent light: the ray leaves at alpha from the outward line, where 1 - cos alpha = (1 - cos psi)(1 - 2/r), and
      // reaches past the hole at r sin alpha / sqrt(1 - 2/r)
      const int32_t ca = 16384 - (((16384 - co) * g2) >> 14);
      const int32_t sa = SQ1M[imin(4096, iabs(ca) >> 2)];
      const int32_t sp = SQ1M[imin(4096, iabs(co) >> 2)];
      if (sp < 256) continue;
      const int32_t b8 = (((rp * sa) >> 14) * ig) >> 14;
      const int32_t bx = (b8 * xu) / sp;
      const int32_t by = (b8 * yu) / sp;
      // swallowed by the shadow?
      const int32_t dy = by - cyc;
      if ((int64_t)bx * bx + (int64_t)dy * dy < rsh2 && by * ey < cut) continue;
      // the orbit's own clock and its rush toward or away from you
      const int32_t gq = (gs * 16384) / (16384 - ((bt * cv) >> 14));
      const int32_t g2q = (gq * gq) >> 14;
      const int32_t v = (((lk * wt[p]) >> 8) * g2q) >> 14;
      if (v <= 0) continue;
      const int32_t t = imin(255, (tk * gq) >> 14);
      splat(CX8 + ((bx * SC) >> 8), CY8 - ((by * SC) >> 8), v, t);
    }
  }
  // the shadow's edge: light that has gone round the hole, brightest on the side coming toward you, flaring white as
  // gas falls in
  const int32_t pb = 12 + ((inner * 3) >> 7) + (flare >> 5);
  const int32_t pt = imin(255, 200 + (flare >> 5));
  for (int32_t j = 0; j < 256; j++) {
    const int32_t th = j << 4;
    const int32_t px = (rsh * SIN[(th + 1024) & 4095]) >> 14;
    int32_t py = cyc + ((rsh * SIN[th]) >> 14);
    if (py * ey > cut) py = cut * ey;
    const int32_t side = py * ey;  // up to the cut toward you
    const int32_t v = imax(4, (pb * (512 + (int32_t)fdiv((int64_t)side * 192, rsh))) >> 9);
    splat(CX8 + ((px * SC) >> 8), CY8 - ((py * SC) >> 8), v, pt);
  }
  for (int o = 0; o < NPIX; o++) {
    const uint32_t l = L[o];
    if (l <= (uint32_t)FLOOR) continue;
    const int32_t t = (int32_t)(TM[o] / l < 255u ? TM[o] / l : 255u);
    const int32_t lum = TONE[imin(4095, (int32_t)(l - FLOOR))];
    PFCanvas::setPixel(o & 63, o >> 6, (uint8_t)((RR[t] * lum) >> 8), (uint8_t)((RG[t] * lum) >> 8), (uint8_t)((RB[t] * lum) >> 8));
  }
  PFCanvas::present();
}
}  // namespace TornDisk
