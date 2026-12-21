// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Home Vector
// Author:  patternflow-lab
// Lineage: original, pattern round 438; homing by path integration (Horst and Marie-Luise Mittelstaedt, 1980) and the systematic search of desert ants (Rüdiger Wehner and Mandyam Srinivasan, 1981), a walk summed step by step with an error in the sense of turning, run back along the sum
// Twin:    incoming/pattern-study/patterns/home-vector.js (the JavaScript is the source of truth)
//
// The device's copy of Home Vector, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step moves sixteen walkers: a sine-table read for the heading, a
// 257-entry arctangent table for the way home, and the step turned through
// the error into each walker's sum, three multiplies; each stamps a 2x2 of
// its trail. Then one pass over the 24 KB of trail fades it, one multiply a
// channel where there is any, and copies it to the frame; the nests' glow is
// added over 15x15 boxes from a 1024-entry table and the heads written over.
// The trail (48 KB) and the finished frame (24 KB) are allocated once in
// setup(); draw() copies the frame out. setup() builds the sine and glow
// tables; no libm call runs after it, and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace HomeVector {
const char* NAME = "Home Vector";
const char* const KNOB_LABELS[4] = {"Veer", "Wander", "Reach", "Nests"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int NW = 16;            // walkers
constexpr int32_t TICK = 33333;   // microseconds a step
constexpr int WARM = 360;         // steps run before the first frame: 12 s
constexpr int32_t VOUT = 180;     // speeds, 256ths of an LED a step
constexpr int32_t VHOME = 300;
constexpr int32_t VSEEK = 170;
constexpr int32_t PITCH = 768;    // a search spiral widens by 3 LEDs a turn
constexpr int32_t RMAX = 6144;    // and gives up at 24 LEDs, going straight for the nest's glow
constexpr int32_t REACH2 = 2304;  // inside 3 LEDs of the nest a walker is home, in 16ths of an LED squared
constexpr uint32_t DEC = 65233;   // what the trail keeps a step, 65536ths: a half-life of 5 s
constexpr uint32_t CUT = 10240;   // and it ends at 40 of 255: under that a dim trail reads on the panel as a brown smudge, not light
constexpr int32_t VMAX = 12743;   // how far a walker veers on the way home at either end of Veer, 65536ths of a turn: 70 degrees
constexpr int32_t BSPREAD = 3500; // each trip out is summed turned by its own error, about 5 degrees either way
constexpr int32_t NOISE = 2000;   // and every step by a little more, about 3 degrees

// a trail's strength out of 256 by what the walker is doing: out, home, searching, making for the glow
static const int32_t LVL[4] = {130, 255, 170, 120};
// walker colours, red, green and blue out of 255: amber, cyan, rose, lime, violet, coral, gold, sky
static const int32_t PAL[24] = {255, 170, 40, 40, 220, 255, 255, 70, 160, 150, 255, 60, 160, 110, 255, 255, 110, 80, 255, 220, 60, 90, 170, 255};
constexpr int NPAL = 8;
// where the nests sit, LEDs, for one to four nests
static const int32_t NEST[32] = {32, 64, 0, 0, 0, 0, 0, 0, 32, 36, 32, 92, 0, 0, 0, 0, 20, 30, 44, 64, 20, 98, 0, 0, 18, 28, 46, 40, 18, 88, 46, 100};
// how much the outward heading wanders a step, at nine places on Wander
static const int32_t WANDER[9] = {0, 700, 1500, 2400, 3400, 4600, 6200, 8200, 11000};
// how long a trip out lasts at least, in steps, at nine places on Reach; up to twice that
static const int32_t TRIP[9] = {24, 34, 48, 66, 90, 120, 160, 210, 270};
// and how much of that, out of 256, for one to four nests
static const int32_t SHARE[4] = {256, 200, 165, 145};
// the arctangent, 65536ths of a turn, of i/256 for i 0..256
static const int32_t ATN[257] = {0, 41, 81, 122, 163, 204, 244, 285, 326, 367, 407, 448, 489, 529, 570, 610, 651, 692, 732, 773, 813, 854, 894, 935, 975, 1015, 1056, 1096, 1136, 1177, 1217, 1257, 1297, 1337, 1377, 1417, 1457, 1497, 1537, 1577, 1617, 1656, 1696, 1736, 1775, 1815, 1854, 1894, 1933, 1973, 2012, 2051, 2090, 2129, 2168, 2207, 2246, 2285, 2324, 2363, 2401, 2440, 2478, 2517, 2555, 2594, 2632, 2670, 2708, 2746, 2784, 2822, 2860, 2897, 2935, 2973, 3010, 3047, 3085, 3122, 3159, 3196, 3233, 3270, 3307, 3344, 3380, 3417, 3453, 3490, 3526, 3562, 3599, 3635, 3670, 3706, 3742, 3778, 3813, 3849, 3884, 3920, 3955, 3990, 4025, 4060, 4095, 4129, 4164, 4199, 4233, 4267, 4302, 4336, 4370, 4404, 4438, 4471, 4505, 4539, 4572, 4605, 4639, 4672, 4705, 4738, 4771, 4803, 4836, 4869, 4901, 4933, 4966, 4998, 5030, 5062, 5094, 5125, 5157, 5188, 5220, 5251, 5282, 5313, 5344, 5375, 5406, 5437, 5467, 5498, 5528, 5559, 5589, 5619, 5649, 5679, 5708, 5738, 5768, 5797, 5826, 5856, 5885, 5914, 5943, 5972, 6000, 6029, 6058, 6086, 6114, 6142, 6171, 6199, 6227, 6254, 6282, 6310, 6337, 6365, 6392, 6419, 6446, 6473, 6500, 6527, 6554, 6580, 6607, 6633, 6660, 6686, 6712, 6738, 6764, 6790, 6815, 6841, 6867, 6892, 6917, 6943, 6968, 6993, 7018, 7043, 7068, 7092, 7117, 7141, 7166, 7190, 7214, 7238, 7262, 7286, 7310, 7334, 7358, 7381, 7405, 7428, 7451, 7475, 7498, 7521, 7544, 7566, 7589, 7612, 7635, 7657, 7679, 7702, 7724, 7746, 7768, 7790, 7812, 7834, 7856, 7877, 7899, 7920, 7942, 7963, 7984, 8005, 8026, 8047, 8068, 8089, 8110, 8131, 8151, 8172, 8192};

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more
static uint8_t GLOW[1024];

static uint16_t* TR = nullptr;  // the trail, 256ths
static uint8_t* OUT = nullptr;  // the finished frame

static int32_t modeW[NW], xW[NW], yW[NW], hxW[NW], hyW[NW], aW[NW], biW[NW], timerW[NW], colW[NW];
static int32_t cxW[NW], cyW[NW], thW[NW], ttW[NW];
static int32_t pulse[4], nxN[4], nyN[4], pn[8];
static int32_t gust = 0, gt = 0, gx = 0, gy = 0, nn = 1;
static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;
static int32_t k1V = 0, k2V = 8192, k3V = 0;

float veerK = 0.0f, wanderK = 2.0f, reachK = 0.0f, nestsK = 1.0f;  // where the Lab opens them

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
// three draws summed, about a bell, -3072..3069
static inline int32_t bell() {
  int32_t s = rndInt(2048);
  s += rndInt(2048);
  s += rndInt(2048);
  return s - 3072;
}

// the sine of a in 65536ths of a turn, Q15, read between table steps
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  const int32_t f = a & 15;
  return (int32_t)SIN[i] + ((((int32_t)SIN[i + 1] - (int32_t)SIN[i]) * f) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }
// the direction of (x, y), 65536ths of a turn
static int32_t atan2Q(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ax >= ay ? ATN[(ay * 256) / ax] : 16384 - ATN[(ax * 256) / ay];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t v = 61440 / (16 + (i >> 4)) - 640;
    GLOW[i] = (uint8_t)(v <= 0 ? 0 : ((v >> 3) > 255 ? 255 : (v >> 3)));
  }
  if (!TR) {
    TR = (uint16_t*)PFMem::alloc(N * 3 * 2);
    OUT = (uint8_t*)PFMem::alloc(N * 3);
  }
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  inited = false;
  tacc = 0;
}

static void placeNests() {
  const int base = (nn - 1) * 8;
  for (int i = 0; i < nn; i++) {
    nxN[i] = NEST[base + i * 2] * 256 + ((sinQ(pn[i * 2] >> 8) * 1280) >> 15);
    nyN[i] = NEST[base + i * 2 + 1] * 256 + ((sinQ(pn[i * 2 + 1] >> 8) * 2048) >> 15);
  }
}

static void rest(int i) {
  modeW[i] = 4;
  timerW[i] = 30 + rndInt(90);
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int p = 0; p < 8; p++) pn[p] = rndInt(65536) << 8;
  placeNests();
  for (int i = 0; i < NW; i++) {
    colW[i] = i % NPAL;
    rest(i);
    timerW[i] = rndInt(150);
  }
  for (int n = 0; n < 4; n++) pulse[n] = 0;
  gust = 1500 + rndInt(1800);
  gt = 0;
  gx = 0;
  gy = 0;
  for (int p = 0; p < N * 3; p++) TR[p] = 0;
}

// a value at nine places across a knob's range, read between them; t runs 0..4096
static inline int32_t lerp9(const int32_t* tab, int32_t t) {
  const int32_t p = t * 8;
  const int32_t i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}

static void step() {
  // the nests drift a few LEDs, each on its own slow beat
  for (int p = 0; p < 8; p++) pn[p] = (pn[p] + 1731 + p * 377) & 0xffffff;
  placeNests();
  for (int n = 0; n < 4; n++) pulse[n] = (pulse[n] * 241) >> 8;

  // now and then a gust carries everyone who is out 21 LEDs up or down the panel, where there is room,
  // over a second and a half, and nobody counts it
  if (gt > 0) gt--;
  else if (--gust <= 0) {
    gust = 1500 + rndInt(1800);
    gt = 45;
    int32_t ga = rndInt(2) == 0 ? 16384 : 49152;
    ga += rndInt(10923) - 5461;
    gx = (cosQ(ga) * 120) >> 15;
    gy = (sinQ(ga) * 120) >> 15;
  }

  const int32_t veer = (k1V * VMAX) >> 12;
  const int32_t wander = lerp9(WANDER, k2V >> 2);
  // shorter where more nests share the panel, so each keeps a star of its own
  const int32_t trip = (lerp9(TRIP, (k3V + 4096) >> 1) * SHARE[nn - 1]) >> 8;

  for (int i = 0; i < NW; i++) {
    const int n = i % nn;
    const int32_t nx = nxN[n];
    const int32_t ny = nyN[n];
    int32_t m = modeW[i];
    if (m == 4) {
      xW[i] = nx;
      yW[i] = ny;
      if (--timerW[i] <= 0) {
        modeW[i] = 0;
        aW[i] = rndInt(65536);
        biW[i] = (bell() * BSPREAD) >> 12;
        hxW[i] = 0;
        hyW[i] = 0;
        timerW[i] = trip + rndInt(trip);
      }
      continue;
    }
    int32_t v = VOUT;
    if (m == 0) {
      aW[i] = (aW[i] + ((bell() * wander) >> 12)) & 65535;
      if (--timerW[i] <= 0) modeW[i] = 1;
    } else if (m == 1) {
      // run back along the sum, re-aimed every step and veering by Veer, so at 0 a straight line and
      // off 0 an equiangular spiral into wherever the sum says home is
      aW[i] = (atan2Q(-hyW[i], -hxW[i]) + veer) & 65535;
      // slowing to a quarter of the distance left, or a veering walker would circle it a step out for ever
      const int32_t ax = hxW[i] < 0 ? -hxW[i] : hxW[i];
      const int32_t ay = hyW[i] < 0 ? -hyW[i] : hyW[i];
      v = (ax > ay ? ax + (ay >> 1) : ay + (ax >> 1)) >> 2;
      v = v > VHOME ? VHOME : v < 40 ? 40 : v;
    } else if (m == 2) {
      // a spiral about where the sum said home was, widening 3 LEDs a turn and half its radius more,
      // so the loops open out as the search goes on
      const int32_t r = ttW[i];
      const int32_t dth = (VSEEK * 10430) / r;
      thW[i] = (thW[i] + dth) & 65535;
      ttW[i] = r + (((PITCH + (r >> 1)) * dth) >> 16);
      const int32_t tx = cxW[i] + ((cosQ(thW[i]) * r) >> 15);
      const int32_t ty = cyW[i] + ((sinQ(thW[i]) * r) >> 15);
      aW[i] = atan2Q(ty - yW[i], tx - xW[i]);
      if (r > RMAX) modeW[i] = 3;
      v = VSEEK;
    } else {
      aW[i] = atan2Q(ny - yW[i], nx - xW[i]);
      v = VHOME;
    }
    const int32_t a = aW[i];
    int32_t dx = (cosQ(a) * v) >> 15;
    int32_t dy = (sinQ(a) * v) >> 15;
    // the step as the walker feels it, which is added to its sum: on the way out turned by the trip's
    // error, so the sum comes home wrong by that much of the distance, and always by a little noise
    const int32_t e = ((m == 0 ? biW[i] : 0) + ((bell() * NOISE) >> 12)) & 65535;
    const int32_t ce = cosQ(e);
    const int32_t se = sinQ(e);
    hxW[i] += (dx * ce - dy * se) >> 15;
    hyW[i] += (dx * se + dy * ce) >> 15;
    if (gt > 0) {
      dx += gx;
      dy += gy;
      if (m == 2) {
        cxW[i] += gx;
        cyW[i] += gy;
      }
    }
    int32_t x = xW[i] + dx;
    int32_t y = yW[i] + dy;
    if (x < 256 || x > 16128) {
      x = x < 256 ? 256 : 16128;
      if (m == 0) aW[i] = (32768 - aW[i]) & 65535;
    }
    if (y < 256 || y > 32512) {
      y = y < 256 ? 256 : 32512;
      if (m == 0) aW[i] = (65536 - aW[i]) & 65535;
    }
    xW[i] = x;
    yW[i] = y;
    const int32_t ex = (x - nx) >> 4;
    const int32_t ey = (y - ny) >> 4;
    const bool home = ex * ex + ey * ey < REACH2;
    if (m == 1) {
      const int32_t sx = hxW[i] >> 4;
      const int32_t sy = hyW[i] >> 4;
      if (sx * sx + sy * sy < 400) {
        // the sum says home: it is, or it searches here
        if (home) {
          rest(i);
          pulse[n] = 256;
          m = 4;
        } else {
          modeW[i] = 2;
          cxW[i] = x;
          cyW[i] = y;
          thW[i] = rndInt(65536);
          ttW[i] = 256;
          m = 2;
        }
      }
    } else if ((m == 2 || m == 3) && home) {
      rest(i);
      pulse[n] = 256;
      m = 4;
    }
    if (m == 4) continue;
    // its trail, two LEDs wide, as bright as what it is doing
    const int32_t lv = LVL[m];
    const int c = colW[i] * 3;
    const uint32_t r8 = (uint32_t)((PAL[c] * lv) >> 8) << 8;
    const uint32_t g8 = (uint32_t)((PAL[c + 1] * lv) >> 8) << 8;
    const uint32_t b8 = (uint32_t)((PAL[c + 2] * lv) >> 8) << 8;
    const int px = (x - 128) >> 8;
    const int py = (y - 128) >> 8;
    for (int v2 = 0; v2 < 2; v2++) {
      const int yy = py + v2;
      if (yy < 0 || yy >= H) continue;
      for (int u = 0; u < 2; u++) {
        const int xx = px + u;
        if (xx < 0 || xx >= W) continue;
        const int p = (yy * W + xx) * 3;
        if (TR[p] < r8) TR[p] = (uint16_t)r8;
        if (TR[p + 1] < g8) TR[p + 1] = (uint16_t)g8;
        if (TR[p + 2] < b8) TR[p + 2] = (uint16_t)b8;
      }
    }
  }

  // the trail fades, and the frame starts from it
  for (int p = 0; p < N * 3; p++) {
    uint32_t t = TR[p];
    if (t == 0) {
      OUT[p] = 0;
      continue;
    }
    t = (t * DEC) >> 16;
    if (t < CUT) t = 0;
    TR[p] = (uint16_t)t;
    OUT[p] = (uint8_t)(t >> 8);
  }
  // the nests glow, brighter as walkers come in
  for (int n = 0; n < nn; n++) {
    const int32_t lvl = 110 + ((pulse[n] * 146) >> 8);
    const int32_t cx = nxN[n];
    const int32_t cy = nyN[n];
    const int x0 = (cx >> 8) - 7;
    const int y0 = (cy >> 8) - 7;
    for (int yy = y0; yy <= y0 + 14; yy++) {
      if (yy < 0 || yy >= H) continue;
      const int32_t dy = (yy * 256 + 128 - cy) >> 4;
      for (int xx = x0; xx <= x0 + 14; xx++) {
        if (xx < 0 || xx >= W) continue;
        const int32_t dx = (xx * 256 + 128 - cx) >> 4;
        const int32_t d2 = (dx * dx + dy * dy) >> 4;
        if (d2 >= 1024) continue;
        const int32_t gl = ((int32_t)GLOW[d2] * lvl) >> 8;
        if (gl == 0) continue;
        const int p = (yy * W + xx) * 3;
        const int32_t r = OUT[p] + gl;
        const int32_t g = OUT[p + 1] + ((gl * 236) >> 8);
        const int32_t b = OUT[p + 2] + ((gl * 200) >> 8);
        OUT[p] = (uint8_t)(r > 255 ? 255 : r);
        OUT[p + 1] = (uint8_t)(g > 255 ? 255 : g);
        OUT[p + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  // and each walker that is out shows as a bright head in its colour
  for (int i = 0; i < NW; i++) {
    if (modeW[i] == 4) continue;
    const int c = colW[i] * 3;
    const uint8_t r = (uint8_t)((PAL[c] + 255) >> 1);
    const uint8_t g = (uint8_t)((PAL[c + 1] + 255) >> 1);
    const uint8_t b = (uint8_t)((PAL[c + 2] + 255) >> 1);
    const int px = (xW[i] - 128) >> 8;
    const int py = (yW[i] - 128) >> 8;
    for (int v2 = 0; v2 < 2; v2++) {
      const int yy = py + v2;
      if (yy < 0 || yy >= H) continue;
      for (int u = 0; u < 2; u++) {
        const int xx = px + u;
        if (xx < 0 || xx >= W) continue;
        const int p = (yy * W + xx) * 3;
        OUT[p] = r;
        OUT[p + 1] = g;
        OUT[p + 2] = b;
      }
    }
  }
}

static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(veerK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(wanderK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(reachK * 4096.0f), -4096, 4096);
  nn = clampI(PFMath::ifloor(nestsK + 0.5f), 1, 4);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &veerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wanderK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &nestsK, 1.0f, 4.0f, 3.0f / 48.0f);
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      PFCanvas::setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace HomeVector
