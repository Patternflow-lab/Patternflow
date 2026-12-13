// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Red Rectangle
// Author:  patternflow-lab
// Lineage: original, pattern round 457; the Red Rectangle round the post-AGB binary HD 44179, its X and its ladder of rungs read as rings of dust thrown out in episodes along the walls of a bipolar cone (Martin Cohen and others, the Hubble picture of 2004), its red glow the extended red emission of dust lit by the star's ultraviolet, all from memory
// Twin:    incoming/pattern-study/patterns/red-rectangle.js (the JavaScript is the source of truth)
//
// The device's copy of Red Rectangle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step throws one or two parcels of the steady trickle and, during an
// episode, a ring's worth on each cone; nothing about a parcel is integrated.
// It keeps the step it left, its speed, its angle off the cone's wall, where
// round the cone it left, its ring's turn, the axis's swing at that moment and
// its light, and a frame works out its place from the clock: its distance is
// one multiply, then ten sine reads and about twenty multiplies turn it round
// the cone, tip it by Tilt and the swing, and turn it across. Parcels inside
// the torus's ellipse that are not on the cone leaning toward you are dropped.
// Its light is one division for the cosine toward you and three table reads,
// and it goes to the four LEDs round it in a light plane and a light-times-
// warmth plane. Each lit LED then divides the two for its warmth and goes
// through one tone table and the warmth ramp. The first update runs fifty
// seconds of outflow before the first frame. The parcels (109 KB) and the two
// planes (64 KB) are allocated once in setup(), which also builds every table.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RedRectangle {
const char* NAME = "Red Rectangle";
const char* const KNOB_LABELS[4] = {"Opening", "Interval", "Tilt", "Wobble"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int NG = 6400;          // dust parcels, a ring
constexpr int32_t TICK = 33333;   // microseconds a step
constexpr int32_t AGEMAX = 1500;  // a parcel is gone after fifty seconds
constexpr int32_t CX8 = 32 << 8;  // the pair on the panel, 256ths of an LED
constexpr int32_t CY8 = 64 << 8;
constexpr int32_t R08 = 2 << 8;      // where a parcel starts out, inside the torus
constexpr int32_t RMAX8 = 100 << 8;  // and past this it is off the panel
constexpr int32_t V0 = 4369;         // the outflow, 2 LEDs a second, as Q16 LEDs a step
constexpr int32_t RT8 = 13 << 8;     // the torus: its radius
constexpr int32_t HT8 = 2 << 8;      // and its half-thickness
constexpr int NTW = 1501;            // how far a ring has turned by its age, out of 4096
constexpr int32_t FLOOR = 48;

float openingK = 0.0f, intervalK = 2.0f, tiltK = 0.0f, wobbleK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t TW[NTW];
static uint16_t BR[101];
static uint8_t TT[101];
static uint16_t PH[257];
static uint8_t PR[256];
static uint8_t PG[256];
static uint8_t PB[256];
static uint8_t TONE[4096];

static int32_t* gt = nullptr;   // the step a parcel left
static uint16_t* gv = nullptr;  // its speed, Q16 LEDs a step
static int8_t* ga = nullptr;    // its angle off the cone's wall, in sine steps
static uint16_t* gp = nullptr;  // where round the cone it left, in sine steps
static int16_t* gs = nullptr;   // how far its ring turns in all, in sine steps
static int16_t* gwx = nullptr;  // the axis's swing across and toward you when it left, Q14
static int16_t* gwy = nullptr;
static uint8_t* gw = nullptr;   // its light
static int8_t* gd = nullptr;    // which cone: 1 up, -1 down
static uint32_t* L = nullptr;   // light
static uint32_t* TM = nullptr;  // light times warmth

static int32_t gi = 0;
static int32_t T = 0;
static int32_t pp = 0;  // the axis's slow turn, 75 seconds a round
static int32_t pn = 0;  // and its nod, 23.3 seconds a round
static int32_t waitS = 0;
static int32_t epLeft = 0;
static int32_t epN = 0;
static int32_t epV = V0;
static int32_t epW = 0;
static int32_t epS = 0;
static int32_t epK = 0;
static int32_t epC[8];
static uint32_t seed = 1;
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
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }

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

static bool ready() { return gt && gv && ga && gp && gs && gwx && gwy && gw && gd && L && TM; }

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
  for (int32_t a = 0; a < NTW; a++) TW[a] = (uint16_t)((4096 * a) / (a + 300));
  for (int32_t r = 0; r <= 100; r++) {
    BR[r] = (uint16_t)((256 * 27) / (27 + (int32_t)((r * isqrt(r * 256)) / 16)));
    TT[r] = (uint8_t)((255 * 484) / (484 + r * r));
  }
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t c = i - 128;
    const int32_t d = 4751 - (3277 * c) / 128;
    PH[i] = (uint16_t)(1309696 / (int32_t)(((int64_t)d * isqrt((int64_t)d * 4096)) / 4096));
  }
  {
    static const int16_t st[5][4] = {
        {0, 255, 24, 14}, {80, 255, 56, 22}, {150, 255, 120, 52}, {210, 255, 196, 140}, {255, 238, 232, 236},
    };
    for (int k = 0; k < 4; k++) {
      const int16_t* a = st[k];
      const int16_t* b = st[k + 1];
      for (int t = a[0]; t <= b[0]; t++) {
        const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
        PR[t] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
        PG[t] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
        PB[t] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
      }
    }
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i ? 22 + (i * 228) / (i + 360) : 0);
  if (!gt) {
    gt = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    gv = (uint16_t*)PFMem::alloc(NG * sizeof(uint16_t));
    ga = (int8_t*)PFMem::alloc(NG);
    gp = (uint16_t*)PFMem::alloc(NG * sizeof(uint16_t));
    gs = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gwx = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gwy = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gw = (uint8_t*)PFMem::alloc(NG);
    gd = (int8_t*)PFMem::alloc(NG);
    L = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
    TM = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
  }
  if (gt)
    for (int k = 0; k < NG; k++) gt[k] = -100000;
  gi = 0;
  T = 0;
  pp = 0;
  pn = 0;
  waitS = 0;
  epLeft = 0;
  epN = 0;
  epV = V0;
  epW = 0;
  epS = 0;
  epK = 0;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(openingK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(intervalK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(tiltK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(wobbleK * 4096.0f)));
}

// the rest before the next episode, in steps: one second at Interval 0, four at 2, fourteen at 4, give or take 40%
static int32_t restSteps() {
  const int32_t base = 30 + ((((k2V * k2V) >> 12) * 24) >> 12);
  return imax(12, (base * (2458 + rndInt(3277))) / 4096);
}

static void put(int32_t v, int32_t a, int32_t p, int32_t s, int32_t w, int32_t d) {
  const int32_t k = gi;
  gi = k + 1 >= NG ? 0 : k + 1;
  gt[k] = T;
  gv[k] = (uint16_t)v;
  ga[k] = (int8_t)a;
  gp[k] = (uint16_t)(p & 4095);
  gs[k] = (int16_t)s;
  // the axis's swing now: its slow turn and a third as much of its nod
  const int32_t P1 = (pp * 4096) / 2250;
  const int32_t P2 = (pn * 4096) / 699;
  gwx[k] = (int16_t)((SIN[P1] * 3 + SIN[P2]) >> 2);
  gwy[k] = (int16_t)((SIN[(P1 + 1024) & 4095] * 3 + SIN[(P2 + 1024) & 4095]) >> 2);
  gw[k] = (uint8_t)w;
  gd[k] = (int8_t)d;
}

static void step() {
  T++;
  pp = pp + 1 >= 2250 ? 0 : pp + 1;
  pn = pn + 1 >= 699 ? 0 : pn + 1;
  // the steady trickle that keeps the cones' walls faintly lit: one or two parcels a step, anywhere round either cone
  const int32_t nt = 1 + (int32_t)(nextR() >> 31);
  for (int32_t n = 0; n < nt; n++) {
    const uint32_t u = nextR();
    const int32_t v = V0 - 262 + (int32_t)(((u & 255) * 524) >> 8);
    put(v, (int32_t)((u >> 8) & 63) - 32, (int32_t)(u >> 14), 300, 36, (u >> 31) ? 1 : -1);
  }
  // an episode: a ring of dust on each cone, thrown over four steps
  if (epLeft > 0) {
    epLeft--;
    for (int32_t d = -1; d <= 1; d += 2) {
      for (int32_t n = 0; n < epN; n++) {
        const uint32_t u = nextR();
        int32_t p = (int32_t)(u & 4095);
        // half the ring is gathered into knots
        if ((u >> 12) & 1) {
          const int32_t c = epC[((u >> 13) & 7) % epK];
          p = c + ((int32_t)((u >> 16) & 255) - 128) + ((int32_t)((u >> 24) & 127) - 64);
        }
        const int32_t v = epV - 22 + (int32_t)(nextR() & 43);
        put(v, (int32_t)(nextR() & 15) - 8, p, epS, epW, d);
      }
    }
  }
  waitS--;
  if (waitS <= 0) {
    const int32_t rest = restSteps();
    waitS = rest;
    // the parcels an episode throws grow with the rest before it, so the cones hold about the same dust at any
    // Interval: about 110 a second of rest, in four steps and two cones
    const int32_t total = imin(1600, (rest * 110) / 30);
    epN = imax(4, total >> 3);
    epLeft = 4;
    const uint32_t u = nextR();
    const bool great = (u & 7) == 0;
    epV = (V0 * (3686 + (int32_t)((u >> 3) & 819))) / 4096;  // 0.9 to 1.1 of the outflow
    if (great) epV = (epV * 4710) / 4096;
    epW = great ? 255 : 110 + (int32_t)((u >> 13) & 63) + (int32_t)((u >> 19) & 31);
    epS = 200 + (int32_t)((u >> 24) & 255) + (int32_t)((u >> 25) & 127);
    epK = 5 + rndInt(4);
    for (int32_t j = 0; j < epK; j++) epC[j] = (int32_t)(nextR() & 4095);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &openingK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &intervalK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &wobbleK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    waitS = 1;
    // fifty seconds of outflow before the first frame, so the panel opens on a full ladder
    for (int32_t k = 0; k < AGEMAX; k++) step();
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
  for (int o = 0; o < NPIX; o++) {
    L[o] = 0;
    TM[o] = 0;
  }
  const int32_t a0 = 228 + ((k1V * 364) >> 12);  // the cones' half-angle, 20 to 52 degrees
  const int32_t tau = (k3V * 603) >> 12;         // the axis tipped toward you, up to 53 degrees
  const int32_t aw = (k4V * 228) >> 12;          // the axis's swing, up to 20 degrees
  // the torus as you see it, an ellipse
  const int32_t sTau = SIN[tau & 4095];
  const int32_t hy8 = HT8 + ((RT8 * iabs(sTau)) >> 14);
  const int32_t qx = 16777216 / RT8;
  const int32_t qy = 16777216 / hy8;
  for (int k = 0; k < NG; k++) {
    const int32_t age = T - gt[k];
    if (age < 0 || age >= AGEMAX) continue;
    const int32_t r8 = R08 + (((int32_t)gv[k] * age) >> 8);
    if (r8 >= RMAX8) continue;
    const int32_t a = a0 + ga[k];
    const int32_t za = ((r8 * SIN[(a + 1024) & 4095]) >> 14) * gd[k];
    const int32_t rho = (r8 * SIN[a & 4095]) >> 14;
    const int32_t ph = ((int32_t)gp[k] + ((gs[k] * (int32_t)TW[age]) >> 12)) & 4095;
    const int32_t px = (rho * SIN[(ph + 1024) & 4095]) >> 14;
    const int32_t pd = (rho * SIN[ph]) >> 14;
    // the axis as it was when the parcel left: tipped toward you by Tilt and its swing, turned across by its swing
    const int32_t tc = (tau + ((aw * gwy[k]) >> 14)) & 4095;
    const int32_t cT = SIN[(tc + 1024) & 4095];
    const int32_t sT = SIN[tc];
    const int32_t y1 = (za * cT - pd * sT) >> 14;
    const int32_t d1 = (za * sT + pd * cT) >> 14;
    const int32_t pc = ((aw * gwx[k]) >> 14) & 4095;
    const int32_t cP = SIN[(pc + 1024) & 4095];
    const int32_t sP = SIN[pc];
    const int32_t X = (px * cP - y1 * sP) >> 14;
    const int32_t Y = (px * sP + y1 * cP) >> 14;
    const int32_t sx = CX8 + X;
    const int32_t sy = CY8 - Y;
    if (sx < -256 || sx >= (W + 1) << 8 || sy < -256 || sy >= (H + 1) << 8) continue;
    // behind the torus? Only the cone that leans toward you rises clear of it
    if (X > -RT8 && X < RT8 && Y > -hy8 && Y < hy8) {
      const int32_t nx = (X * qx) >> 12;
      const int32_t ny = (Y * qy) >> 12;
      if (nx * nx + ny * ny < 16777216) {
        const bool near = gd[k] * tau > 0 && iabs(za) > HT8;
        if (!near) continue;
      }
    }
    const int32_t rl = r8 >> 8;
    int32_t ci = 128 + (d1 * 128) / r8;
    if (ci < 0) ci = 0;
    if (ci > 256) ci = 256;
    const int32_t v = ((int32_t)gw[k] * (int32_t)BR[rl] * (int32_t)PH[ci]) >> 13;
    splat(sx, sy, v, TT[rl]);
  }
  for (int o = 0; o < NPIX; o++) {
    const uint32_t l = L[o];
    if (l <= (uint32_t)FLOOR) continue;
    const int32_t t = (int32_t)imin(255, (int32_t)(TM[o] / l));
    const int32_t lum = TONE[imin(4095, (int32_t)(l - FLOOR))];
    PFCanvas::setPixel(o & 63, o >> 6, (uint8_t)((PR[t] * lum) >> 8), (uint8_t)((PG[t] * lum) >> 8), (uint8_t)((PB[t] * lum) >> 8));
  }
  PFCanvas::present();
}
}  // namespace RedRectangle
