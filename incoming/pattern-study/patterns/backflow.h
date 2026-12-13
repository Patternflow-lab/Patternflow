// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Backflow
// Author:  patternflow-lab
// Lineage: original, pattern round 452; the twin-exhaust jets of Roger Blandford and Martin Rees (1974) and the cocoon of Peter Scheuer (1974), the edge-darkened and edge-brightened classes of Bernard Fanaroff and Julia Riley (1974), synchrotron ageing that leaves the oldest plasma nearest the core (Kardashev 1962, Jaffe and Perola 1973), the VLA picture of Cygnus A by Richard Perley, John Dreher and John Cowan (1984), the double-double radio galaxies of Arno Schoenmakers and colleagues (2000), the X-shaped radio galaxies David Merritt and Ron Ekers (2002) read as a spin flip after a merger, and the buoyant bubbles of Eugene Churazov and colleagues (2001), all from memory
// Twin:    incoming/pattern-study/patterns/backflow.js (the JavaScript is the source of truth)
//
// The device's copy of Backflow, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step turns the jet axis on its cone from the sine table, launches
// one knot into one jet and then the other, and moves every particle: a knot
// by its velocity, with one squared distance to see whether it has reached its
// hotspot; a blob of lobe plasma by its velocity times 63/64, plus a turbulent
// kick cut from one random word and a rise away from the middle. A frame
// projects every particle with two multiplies for the tilt: a knot is drawn as
// a streak of four points back along its step into three 16-bit light buffers,
// each shared by the four LEDs round it, with its Doppler boost from a table;
// a blob is added the same way into a half-size grid of 32 by 64 cells, its
// colour and brightness read from a table by its age. The grid is then spread
// back over the LEDs, nine sixteenths from its own cell and the rest from its
// neighbours, the hotspots and the core are round glows read from tables
// over their own boxes, and each lit LED goes through one 4096-step tone
// table. The particles (70 KB), the light (48 KB) and the grid (24 KB) are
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

namespace Backflow {
const char* NAME = "Backflow";
const char* const KNOB_LABELS[4] = {"Power", "Tilt", "Precession", "Restart"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int HW = W >> 1;
constexpr int HH = H >> 1;
constexpr int N = 2400;          // knots of jet and blobs of lobe plasma
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 1800;       // steps run before the first frame: at most 60 s, at least 30 (update)
constexpr int32_t PH = 1048576;  // a phase turn
constexpr int32_t CX = 32 << 8;  // the core, in 256ths of an LED
constexpr int32_t CY = 64 << 8;
// positions and velocities are in 4096ths of an LED, and velocities per step
constexpr int32_t AMAX = 1800;  // steps a blob of plasma lives: 60 s
constexpr uint8_t FREE = 0;
constexpr uint8_t KNOT = 1;  // 1 and 2: a knot in the northern or the southern jet
constexpr uint8_t PLASMA = 3;

float powerK = 0.0f, tiltK = 2.0f, precessionK = 0.0f, restartK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t COLR[64], COLG[64], COLB[64], AGEW[64];
static int16_t BOOST[257];
static int16_t GLO[1600];
static int16_t CORE[1600];
static uint8_t TONE[4096];

static uint8_t* pt = nullptr;  // FREE, KNOT + side, PLASMA
static int32_t* px = nullptr;  // position
static int32_t* py = nullptr;
static int32_t* pz = nullptr;
static int32_t* vx = nullptr;  // velocity
static int32_t* vy = nullptr;
static int32_t* vz = nullptr;
static int16_t* pa = nullptr;  // age in steps
static int16_t* pb = nullptr;  // brightness
static uint16_t* LR = nullptr;  // one frame's light
static uint16_t* LG = nullptr;
static uint16_t* LB = nullptr;
static uint32_t* HR = nullptr;  // the lobes on the half-size grid
static uint32_t* HG = nullptr;
static uint32_t* HB = nullptr;

static uint32_t seed = 1, es = 1;
static int32_t axV = 0, ayV = 16384, azV = 0, prc = 0, th = 0, tp = 0, iz = 0, dxV = 0, dzV = 0;
static int32_t lh[2] = {1536, 1536}, hb[2] = {0, 0}, hx[2] = {0, 0}, hy[2] = {0, 0}, hz[2] = {0, 0};
static int32_t gen = 1, reach = 1536, fr = 4096, ep = 4096, asV = 0, onV = 1, timer = 0, alt = 0, kb = 256, shock = 0, wph = 0, flick = 0, cursor = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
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
// the sky's own stream for the bursts, the axis and the core's flicker, so turning a knob does not reshuffle them
static inline uint32_t nextE() {
  uint32_t s = es;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  es = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextE() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t sinP(int32_t p) { return SIN[(p >> 8) & 4095]; }
static inline int32_t cosP(int32_t p) { return SIN[((p >> 8) + 1024) & 4095]; }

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
  {
    // the plasma's colour and brightness by age, in 64 steps of 28 ticks: 9% dimmer a step for eight, then 1%
    static const int16_t stops[7][4] = {
        {0, 170, 205, 255}, {2, 235, 240, 255}, {6, 255, 228, 170}, {14, 255, 170, 90}, {26, 240, 105, 50}, {42, 190, 60, 40}, {63, 130, 35, 30},
    };
    int32_t w = 256 << 8;
    for (int32_t k = 0; k < 64; k++) {
      int s = 0;
      while (stops[s + 1][0] < k) s++;
      const int16_t* a = stops[s];
      const int16_t* b = stops[s + 1];
      const int32_t t = ((k - a[0]) * 256) / (b[0] - a[0]);
      COLR[k] = (int16_t)(a[1] + (((b[1] - a[1]) * t) >> 8));
      COLG[k] = (int16_t)(a[2] + (((b[2] - a[2]) * t) >> 8));
      COLB[k] = (int16_t)(a[3] + (((b[3] - a[3]) * t) >> 8));
      AGEW[k] = (int16_t)(w >> 8);
      w = (w * (k < 8 ? 232 : 253)) >> 8;
    }
  }
  // Doppler boost of jet light moving at 0.6 c, (1 / (1 - 0.6 cos))^3 in 256ths
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t dq = (i - 128) * 32;
    const int32_t b1 = 16777216 / (4096 - ((2458 * dq) >> 12));
    const int32_t b3 = (((b1 * b1) >> 12) * b1) >> 12;
    BOOST[i] = (int16_t)imin(4000, b3 >> 4);
  }
  for (int32_t d = 0; d < 1600; d++) {
    const int32_t q = 1600 - d;
    GLO[d] = (int16_t)((((q * q) >> 10) * q) >> 12);
    CORE[d] = (int16_t)(d < 100 ? 1024 : d < 220 ? 1024 - ((d - 100) * 1024) / 120 : 0);
  }
  for (int64_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)((i * 255 * 4496) / (4096 * (i + 400)));
  if (!pt) {
    pt = (uint8_t*)PFMem::alloc(N);
    px = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    py = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    pz = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    vx = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    vy = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    vz = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    pa = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    pb = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    LR = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LG = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LB = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    HR = (uint32_t*)PFMem::alloc(HW * HH * sizeof(uint32_t));
    HG = (uint32_t*)PFMem::alloc(HW * HH * sizeof(uint32_t));
    HB = (uint32_t*)PFMem::alloc(HW * HH * sizeof(uint32_t));
  }
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(powerK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(tiltK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(precessionK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(restartK * 4096.0f), 0, 4096);
}

static void initWorld() {
  seed = rnd32() | 1u;
  es = rnd32() | 1u;
  for (int i = 0; i < N; i++) pt[i] = FREE;
  // the rest as the JavaScript's newState() leaves it
  axV = 0, ayV = 16384, azV = 0, dxV = 0, dzV = 0;
  for (int s = 0; s < 2; s++) lh[s] = 1536, hb[s] = 0, hx[s] = 0, hy[s] = 0, hz[s] = 0;
  iz = 0, gen = 1, reach = 1536, fr = 4096, onV = 1, timer = 0, alt = 0, kb = 256, shock = 0, flick = 0, cursor = 0, tacc = 0;
  prc = rndInt(1024) << 10;
  wph = rndInt(1024) << 10;
  th = rndInt(233017) - 116508;
  tp = th;
  asV = rndInt(2867) - 1433;
  ep = 2458 + rndInt(3277);
}

// a free slot near the cursor, or the one at the cursor
static int32_t allocP() {
  int32_t i = cursor;
  for (int k = 0; k < 48; k++) {
    if (pt[i] == FREE) break;
    i++;
    if (i >= N) i = 0;
  }
  cursor = i + 1 >= N ? 0 : i + 1;
  return i;
}

// a new burst: the hotspots start again a few LEDs out, and the black hole's spin has flipped, so the new jets
// mostly leave at another angle, and one jet runs into thicker gas than the other
static void restart() {
  onV = 1;
  timer = 0;
  lh[0] = 1536;
  lh[1] = 1536;
  hx[0] = hy[0] = hz[0] = 0;
  hx[1] = hy[1] = hz[1] = 0;
  // one burst in four keeps the old axis and stops halfway, a new pair of lobes inside the old one; the others
  // leave at least 25 degrees from it and 15 from the one before, within 60 degrees of upright and leaning up to 12
  // toward you or away, and run most of the way
  const int32_t old = th;
  if (rndInt(4) == 0) {
    th = clampI(th + rndInt(29127) - 14563, -174763, 174763);
    fr = 1843 + rndInt(820);
  } else {
    fr = 3277 + rndInt(820);
    int32_t nt = rndInt(349526) - 174763;
    for (int k = 0; k < 6 && (iabs(nt - th) < 72818 || iabs(nt - tp) < 43691); k++) nt = rndInt(349526) - 174763;
    th = nt;
    iz = rndInt(69905) - 34952;
  }
  tp = old;
  asV = rndInt(2867) - 1433;
  ep = 2458 + rndInt(3277);
  gen++;
}

static void step() {
  const int32_t pw = (k1V + 4096) >> 1;  // 0 edge-darkened plumes .. 4096 fast thin jets
  // the axis precesses round a cone about its sky angle, and its head wanders
  const int32_t u3 = (k3V + 4096) >> 1;
  const int32_t cone = (((u3 * u3) >> 12) * 116508) >> 12;
  prc = (prc + 874) & (PH - 1);
  dxV += rndInt(81) - 40 - (dxV >> 6);
  dzV += rndInt(81) - 40 - (dzV >> 6);
  dxV = clampI(dxV, -1500, 1500);
  dzV = clampI(dzV, -1500, 1500);
  const int32_t sb = sinP(th);
  const int32_t cb = cosP(th);
  const int32_t sc = sinP(cone);
  const int32_t cc = cosP(cone);
  const int32_t pc = (sc * cosP(prc)) >> 14;
  const int32_t ci = cosP(iz);
  axV = (((((sb * cc) >> 14) + ((cb * pc) >> 14)) * ci) >> 14) + dxV;
  ayV = (((((cb * cc) >> 14) - ((sb * pc) >> 14)) * ci) >> 14);
  azV = ((sinP(iz) * cc) >> 14) + ((sc * sinP(prc)) >> 14) + dzV;
  // the hotspots drill outward, slower the farther they are, and stop 27 LEDs to the side or 60 up and down;
  // each burst stops short of that by chance, and Restart cuts it shorter
  int32_t lmax = (28 + ((pw * 30) >> 12)) << 8;
  const int32_t axa = axV < 0 ? -axV : axV;
  const int32_t aya = ayV < 0 ? -ayV : ayV;
  if (axa > 0) lmax = imin(lmax, 113246208 / axa);
  if (aya > 0) lmax = imin(lmax, 251658240 / aya);
  reach = ((lmax - ((lmax * ((k4V * 2458) >> 12)) >> 12)) * fr) >> 12;
  const int32_t c256 = ((307 + ((pw * 410) >> 12)) * ep) >> 12;
  if (onV) {
    for (int s = 0; s < 2; s++) {
      const int32_t fs = s == 0 ? 4096 + asV : 4096 - asV;
      lh[s] += (((c256 * fs) >> 12) << 8) / (lh[s] + 1024);
      if (lh[s] > lmax) lh[s] = lmax;
    }
    // once a hotspot gets there the core runs a few seconds more, then goes quiet
    if (timer == 0 && (lh[0] >= reach || lh[1] >= reach)) timer = 1 + (((30 + rndInt(240)) * (4096 - ((k4V * 3277) >> 12))) >> 12);
    if (timer > 0) {
      timer--;
      if (timer == 0) {
        onV = 0;
        timer = ((30 + rndInt(210)) * (4096 - ((k4V * 2048) >> 12))) >> 12;
      }
    }
  } else {
    timer--;
    if (timer <= 0) restart();
  }
  // the knots' brightness walks, and now and then an internal shock sends out a bright knot
  kb += rndInt(21) - 10 + ((256 - kb) >> 5);
  if (shock > 0)
    shock--;
  else if (rndInt(50) == 0)
    shock = 5;
  wph = (wph + rndInt(6001) - 3000) & (PH - 1);
  flick += rndInt(41) - 20 - (flick >> 4);
  // a knot each step, into one jet and then the other
  const int32_t vj = 4096 + ((pw * 4096) >> 12) + 2048;
  if (onV) {
    const int s = alt;
    alt ^= 1;
    const int32_t sg = s == 0 ? 1 : -1;
    const int32_t i = allocP();
    pt[i] = (uint8_t)(KNOT + s);
    px[i] = sg * ((axV * 8192) >> 14);
    py[i] = sg * ((ayV * 8192) >> 14);
    pz[i] = sg * ((azV * 8192) >> 14);
    vx[i] = sg * ((axV * vj) >> 14);
    vy[i] = sg * ((ayV * vj) >> 14);
    vz[i] = sg * ((azV * vj) >> 14);
    pa[i] = 0;
    pb[i] = (int16_t)((kb * (shock > 0 ? 3 : 1) * 300) >> 8);
  }
  const int32_t drag = ((((4096 - pw) * (4096 - pw)) >> 12) * 600) >> 12;  // knots lose this many 4096ths a step
  const int32_t lat = ((4096 - pw) * 10) >> 12;
  const int32_t vb = 384 + ((pw * 384) >> 12);  // the backflow, 4096ths of an LED a step
  const int32_t spr = 480 - ((pw * 160) >> 12);
  const int32_t wx = (50 * cosP(wph)) >> 14;
  const int32_t wz = (50 * sinP(wph)) >> 14;
  for (int s = 0; s < 2; s++) hb[s] -= hb[s] >> 4;
  for (int32_t i = 0; i < N; i++) {
    const uint8_t t = pt[i];
    if (t == FREE) continue;
    if (t != PLASMA) {
      // a knot: slows if the jet is weak, spreads, and turns into plasma at the hotspot or when it stalls
      if (drag > 0) {
        vx[i] -= (vx[i] * drag) / 4096;
        vy[i] -= (vy[i] * drag) / 4096;
        vz[i] -= (vz[i] * drag) / 4096;
      }
      if (lat > 0) {
        const uint32_t r = nextR();
        vx[i] += (((int32_t)(r & 255) - 128) * lat) >> 3;
        vz[i] += (((int32_t)((r >> 8) & 255) - 128) * lat) >> 3;
      }
      px[i] += vx[i];
      py[i] += vy[i];
      pz[i] += vz[i];
      pa[i]++;
      const int s = t - KNOT;
      const int32_t x8 = px[i] >> 4;
      const int32_t y8 = py[i] >> 4;
      const int32_t z8 = pz[i] >> 4;
      const int32_t r2 = x8 * x8 + y8 * y8 + z8 * z8;
      const int32_t v2 = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
      const int32_t L = lh[s];
      if (r2 >= L * L || v2 < 1500000) {
        const int32_t sg = s == 0 ? 1 : -1;
        if (r2 >= L * L) {
          hb[s] += pb[i];
          hx[s] += (px[i] - hx[s]) >> 3;
          hy[s] += (py[i] - hy[s]) >> 3;
          hz[s] += (pz[i] - hz[s]) >> 3;
        }
        // at the hotspot the plasma turns and flows back; a knot that stalls on the way flares on outward as a plume,
        // brighter the weaker the jet, as the jets that stall shine most near the core
        const uint32_t r = nextR();
        const int32_t va = r2 >= L * L ? -vb : vb >> 1;
        const int32_t sp = r2 >= L * L ? spr : spr + (spr >> 1);
        pt[i] = PLASMA;
        vx[i] = sg * ((axV * va) >> 14) + ((((int32_t)(r & 1023) - 512) * sp) >> 9);
        vy[i] = sg * ((ayV * va) >> 14) + ((((int32_t)((r >> 10) & 1023) - 512) * sp) >> 9);
        vz[i] = sg * ((azV * va) >> 14) + ((((int32_t)((r >> 20) & 1023) - 512) * sp) >> 9);
        pa[i] = 0;
        pb[i] = (int16_t)(r2 >= L * L ? 130 + (pb[i] >> 1) : ((130 + (pb[i] >> 1)) * (8192 - pw)) >> 12);
        continue;
      }
      if (x8 > 12288 || x8 < -12288 || y8 > 23040 || y8 < -23040) pt[i] = FREE;
      continue;
    }
    // plasma: drag, a little turbulence, the wind, and a buoyant rise away from the galaxy, faster the farther out
    const uint32_t r = nextR();
    vx[i] = (vx[i] * 63) / 64 + (((int32_t)(r & 1023) - 496) >> 6) + px[i] / 65536;
    vy[i] = (vy[i] * 63) / 64 + (((int32_t)((r >> 10) & 1023) - 496) >> 6) + py[i] / 65536;
    vz[i] = (vz[i] * 63) / 64 + (((int32_t)((r >> 20) & 1023) - 496) >> 6) + pz[i] / 65536;
    px[i] += vx[i] + wx;
    py[i] += vy[i];
    pz[i] += vz[i] + wz;
    pa[i]++;
    const int32_t x8 = px[i] >> 4;
    const int32_t y8 = py[i] >> 4;
    if (pa[i] > AMAX || x8 > 12288 || x8 < -12288 || y8 > 23040 || y8 < -23040) pt[i] = FREE;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &powerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &precessionK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &restartK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!pt || !px || !py || !pz || !vx || !vy || !vz || !pa || !pb || !LR || !LG || !LB || !HR || !HG || !HB) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    // run the sky until the second burst's hotspots are most of the way out, so it opens on an old pair and a new one
    for (int k = 0; k < WARM; k++) {
      step();
      if (k >= 900 && gen >= 2 && onV && lh[0] * 10 >= reach * 7) break;
    }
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

// add light at (x, y) in 256ths of an LED to the four half-size cells round it
static void splatH(int32_t x, int32_t y, int32_t cr, int32_t cg, int32_t cb) {
  const int32_t u = (x >> 1) - 128;
  const int32_t v = (y >> 1) - 128;
  const int32_t ix = u >> 8;
  const int32_t iy = v >> 8;
  if (ix < -1 || ix >= HW || iy < -1 || iy >= HH) return;
  const int32_t fx = u & 255;
  const int32_t fy = v & 255;
  const int32_t w00 = ((256 - fx) * (256 - fy)) >> 8;
  const int32_t w10 = (fx * (256 - fy)) >> 8;
  const int32_t w01 = ((256 - fx) * fy) >> 8;
  const int32_t w11 = (fx * fy) >> 8;
  if (iy >= 0) {
    const int32_t o = iy * HW + ix;
    if (ix >= 0) {
      HR[o] += (uint32_t)((cr * w00) >> 8);
      HG[o] += (uint32_t)((cg * w00) >> 8);
      HB[o] += (uint32_t)((cb * w00) >> 8);
    }
    if (ix + 1 < HW) {
      HR[o + 1] += (uint32_t)((cr * w10) >> 8);
      HG[o + 1] += (uint32_t)((cg * w10) >> 8);
      HB[o + 1] += (uint32_t)((cb * w10) >> 8);
    }
  }
  if (iy + 1 < HH) {
    const int32_t o = (iy + 1) * HW + ix;
    if (ix >= 0) {
      HR[o] += (uint32_t)((cr * w01) >> 8);
      HG[o] += (uint32_t)((cg * w01) >> 8);
      HB[o] += (uint32_t)((cb * w01) >> 8);
    }
    if (ix + 1 < HW) {
      HR[o + 1] += (uint32_t)((cr * w11) >> 8);
      HG[o + 1] += (uint32_t)((cg * w11) >> 8);
      HB[o + 1] += (uint32_t)((cb * w11) >> 8);
    }
  }
}

// spread the half-size grid over the LEDs: each LED takes 3/4 of its own cell and 1/4 of the next one over, each way
static void spreadH() {
  for (int32_t y = 0; y < H; y++) {
    const int32_t cy = y >> 1;
    const int32_t ny = (y & 1) ? imin(HH - 1, cy + 1) : imax(0, cy - 1);
    const int32_t ra = cy * HW;
    const int32_t rb = ny * HW;
    const int32_t o = y * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t cx = x >> 1;
      const int32_t nx = (x & 1) ? imin(HW - 1, cx + 1) : imax(0, cx - 1);
      const int32_t a = ra + cx;
      const int32_t b = ra + nx;
      const int32_t d = rb + cx;
      const int32_t e = rb + nx;
      if ((HR[a] | HR[b] | HR[d] | HR[e] | HG[a] | HG[b] | HG[d] | HG[e] | HB[a] | HB[b] | HB[d] | HB[e]) == 0) continue;
      LR[o + x] += (uint16_t)imin(4095, (int32_t)((HR[a] * 9 + (HR[b] + HR[d]) * 3 + HR[e]) >> 4));
      LG[o + x] += (uint16_t)imin(4095, (int32_t)((HG[a] * 9 + (HG[b] + HG[d]) * 3 + HG[e]) >> 4));
      LB[o + x] += (uint16_t)imin(4095, (int32_t)((HB[a] * 9 + (HB[b] + HB[d]) * 3 + HB[e]) >> 4));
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
  if (!pt || !LR || !HR || !inited) {
    PFCanvas::present();
    return;
  }
  memset(LR, 0, NPIX * sizeof(uint16_t));
  memset(LG, 0, NPIX * sizeof(uint16_t));
  memset(LB, 0, NPIX * sizeof(uint16_t));
  memset(HR, 0, HW * HH * sizeof(uint32_t));
  memset(HG, 0, HW * HH * sizeof(uint32_t));
  memset(HB, 0, HW * HH * sizeof(uint32_t));
  // the tilt toward you: 5 degrees times the knob squared
  const int32_t tilt = (((k2V * k2V) >> 12) * 14564) >> 12;
  const int32_t c = cosP(tilt);
  const int32_t s = sinP(tilt);
  // how much each jet comes toward you, and its boost
  const int32_t dn = (ayV * s + azV * c) >> 14;
  const int32_t bn = BOOST[clampI(128 + (dn >> 7), 0, 256)];
  const int32_t bs = BOOST[clampI(128 - (dn >> 7), 0, 256)];
  const int32_t pw = (k1V + 4096) >> 1;
  const int32_t kf = 64 + (((4096 - pw) * 448) >> 12);  // weak jets shine brighter near the core
  for (int32_t i = 0; i < N; i++) {
    const uint8_t t = pt[i];
    if (t == FREE) continue;
    const int32_t x8 = px[i] >> 4;
    const int32_t y8 = py[i] >> 4;
    const int32_t z8 = pz[i] >> 4;
    const int32_t sx = CX + x8;
    const int32_t sy = CY - ((y8 * c - z8 * s) >> 14);
    if (t != PLASMA) {
      // a knot is drawn as a streak back along the step it just made, so the knots of one jet join into a line
      const int32_t w = (((pb[i] * (t == KNOT ? bn : bs)) >> 8) * kf) >> 10;
      const int32_t qx = vx[i] >> 5;
      const int32_t qy = (((vy[i] >> 4) * c - (vz[i] >> 4) * s) >> 14) >> 1;
      const int32_t cr = (COLR[0] * w) >> 8;
      const int32_t cg = (COLG[0] * w) >> 8;
      const int32_t cbl = (COLB[0] * w) >> 8;
      for (int32_t k = 0; k < 4; k++) splat(sx - qx * k, sy + qy * k, cr, cg, cbl);
      continue;
    }
    const int32_t a = imin(63, (pa[i] * 37) >> 10);
    const int32_t w = (AGEW[a] * pb[i]) >> 8;
    splatH(sx, sy, (COLR[a] * w) >> 8, (COLG[a] * w) >> 8, (COLB[a] * w) >> 8);
  }
  spreadH();
  // the hotspots where the knots land
  for (int h = 0; h < 2; h++) {
    if (hb[h] < 40) continue;
    const int32_t x8 = hx[h] >> 4;
    const int32_t y8 = hy[h] >> 4;
    const int32_t z8 = hz[h] >> 4;
    const int32_t sx = CX + x8;
    const int32_t sy = CY - ((y8 * c - z8 * s) >> 14);
    sprite(GLO, sx, sy, 768, imin(1400, hb[h] >> 2), 230, 238, 255, 1024);
  }
  // the core, brighter as the jet turns toward you and while it is on
  const int32_t cb = (imax(0, (onV ? 260 : 90) + flick) * bn) >> 8;
  // while it runs, a jet pointing at you is beamed: its glow spreads round the core, eleven LEDs at the most
  const int32_t bm = imax(bn, bs);
  if (onV && bm > 400) sprite(GLO, CX, CY, 2816, imin(1200, (bm - 400) >> 1), 200, 215, 255, 52);
  sprite(GLO, CX, CY, 1024, cb, 200, 220, 255, 640);
  sprite(CORE, CX, CY, 512, 700 + (cb >> 1), 255, 255, 255, 256);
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
}  // namespace Backflow
