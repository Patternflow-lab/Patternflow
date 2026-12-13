// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Phantom Jets
// Author:  patternflow-lab
// Lineage: original, pattern round 453; the south-polar plume of Enceladus that Cassini found in 2005 and saw backlit at high phase, the tiger-stripe fissures, the curtain eruptions that Joseph Spitale and colleagues (2015) showed can look like discrete jets where a curtain is seen edge-on, and forward scattering by micron grains whose lobe narrows as the grain grows, all from memory
// Twin:    incoming/pattern-study/patterns/phantom-jets.js (the JavaScript is the source of truth)
//
// The device's copy of Phantom Jets, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step opens and closes the fissures and tries some thirteen grains,
// about half of which leave, each with one table read for the height of the
// ice and one for the length of its lean. It fades a long exposure by 218/256,
// letting the faintest light go out, and then moves every grain: its squared
// distance from the moon's centre picks the pull from a table of GM / r^3 by
// r^2, three multiplies give the pull and three adds the move. In the same
// pass the grain is turned into the view with eight multiplies, dropped if the
// moon hides or shades it (two squared lengths and a dot product with the Sun)
// and its light, read from an eight-size table built once a step, is added to
// the four LEDs round it, or to the four cells round it on a half-size grid for
// the fine grains. A frame spreads that grid over the LEDs, adds the rim from a
// list of the LEDs near the limb with four sub-samples each, and puts each lit
// LED through one 4096-step tone table. The grains (55 KB), the exposure
// (20 KB), the frame (32 KB) and the rim list (16 KB) are allocated once in
// setup(), which also builds every table. No libm call runs, and nothing is
// allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PhantomJets {
const char* NAME = "Phantom Jets";
const char* const KNOB_LABELS[4] = {"Curtain", "Launch", "Phase", "Tilt"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int HW = W >> 1;
constexpr int HH = H >> 1;
constexpr int N = 2100;          // ice grains
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 420;        // steps run before the first frame: 14 s, so the arcs are full
constexpr int32_t PH = 1048576;  // a phase turn
constexpr int32_t CX = 32 << 8;  // the moon's centre on the panel, in 256ths of an LED
constexpr int32_t CY = 103 << 8;
constexpr int32_t RL = 18;                         // its radius in LEDs
constexpr int32_t R2Q12 = (RL * RL) << 12;         // its radius squared in 4096ths of an LED squared
constexpr int32_t R6SQ = (RL * 64) * (RL * 64);    // and in 64ths of an LED, squared
// positions are in the moon's frame in 65536ths of an LED, y along the south pole, x along the fissures;
// velocities are 65536ths of an LED a step
constexpr int32_t VESC = 43690;  // the escape speed, two thirds of an LED a step
constexpr int JN = 10;           // vents
constexpr uint8_t FREE = 0;
constexpr uint8_t LIVE = 1;
constexpr int32_t FADE = 218;  // the exposure keeps 218/256 of its light a step, so a grain trails about seven steps
constexpr int RIMMAX = 1024;

float curtainK = 0.0f, launchK = 2.0f, phaseK = 0.0f, tiltK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t KT[4098];
static int16_t YT[1025];
static int16_t ISQ[769];
static int16_t EXPT[256];
static uint8_t TONE[4096];
static const int16_t GW[8] = {10, 13, 16, 88, 104, 120, 134, 150};
static const int16_t GD[8] = {40, 52, 68, 104, 136, 172, 212, 256};

static uint8_t* pt = nullptr;  // FREE or LIVE
static uint8_t* ps = nullptr;  // size, 0..255
static int32_t* px = nullptr;  // position
static int32_t* py = nullptr;
static int32_t* pz = nullptr;
static int32_t* vx = nullptr;  // velocity
static int32_t* vy = nullptr;
static int32_t* vz = nullptr;
static uint16_t* tl = nullptr;  // the exposure, full size for the big grains
static uint16_t* hl = nullptr;  // and on the half-size grid for the fine ones
static uint16_t* LT = nullptr;  // one frame's white light: the big grains and the rim
static uint16_t* LS = nullptr;  // and its blue light, the fine grains
static int16_t* RIMI = nullptr;  // the rim: LED, offset from the centre, distance, four normals' z
static int16_t* RIMX = nullptr;
static int16_t* RIMY = nullptr;
static int16_t* RIMD = nullptr;
static int16_t* RIMZ = nullptr;
static int32_t NRIM = 0;

static int32_t jsV[JN], ju[JN], ja[JN], jb[JN], jw[JN], jl[JN];
static int32_t act[4] = {256, 256, 256, 256};
static uint32_t seed = 1, es = 1;
static int32_t vph = 0, vsp = 190, pw = 0, wob = 0, acc = 0, cursor = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static int32_t V[11];
static int32_t LW[8];  // each size's light this step

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
// the moon's own stream for the vents, the fissures and the drift of the view, so a knob does not reshuffle them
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
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t sinP(int32_t p) { return SIN[(p >> 8) & 4095]; }
static inline int32_t cosP(int32_t p) { return SIN[((p >> 8) + 1024) & 4095]; }

static int32_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return (int32_t)lo;
}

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
  // the moon's pull a step, GM / r^3 in Q24, by r^2 in bins of 4 LEDs squared
  for (int32_t i = 0; i < 4098; i++) {
    const int64_t j = imax(81, i);
    KT[i] = (int16_t)(2147483648LL / (j * isqrt(j << 16)));
  }
  for (int32_t q = 0; q <= 1024; q++) YT[q] = (int16_t)isqrt((int64_t)(4096 - q) << 12);
  for (int32_t k = 0; k <= 768; k++) ISQ[k] = (int16_t)(16777216 / isqrt((int64_t)(2048 + 8 * k) << 12));
  {
    int32_t e = 4096;
    for (int i = 0; i < 256; i++) {
      EXPT[i] = (int16_t)e;
      e = (e * 3970) >> 12;
    }
  }
  for (int64_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i < 1200 ? (i * 254 * 1800) / (1200 * (i + 600)) : 254);
  if (!pt) {
    pt = (uint8_t*)PFMem::alloc(N);
    ps = (uint8_t*)PFMem::alloc(N);
    px = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    py = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    pz = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    vx = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    vy = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    vz = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    tl = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    hl = (uint16_t*)PFMem::alloc(HW * HH * sizeof(uint16_t));
    LT = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LS = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    RIMI = (int16_t*)PFMem::alloc(RIMMAX * sizeof(int16_t));
    RIMX = (int16_t*)PFMem::alloc(RIMMAX * sizeof(int16_t));
    RIMY = (int16_t*)PFMem::alloc(RIMMAX * sizeof(int16_t));
    RIMD = (int16_t*)PFMem::alloc(RIMMAX * sizeof(int16_t));
    RIMZ = (int16_t*)PFMem::alloc(RIMMAX * 4 * sizeof(int16_t));
  }
  // the rim: the LEDs within six of the limb inside and two outside, with their distance from the centre in 256ths
  // and four sub-samples each of how far the surface faces away from you (the z of its normal, Q14)
  if (RIMI && RIMX && RIMY && RIMD && RIMZ) {
    NRIM = 0;
    for (int32_t y = 0; y < H; y++) {
      for (int32_t x = 0; x < W; x++) {
        const int32_t dx = x * 256 + 128 - CX;
        const int32_t dy = CY - (y * 256 + 128);
        const int32_t d = isqrt((int64_t)dx * dx + (int64_t)dy * dy);
        if (d < (RL - 6) * 256 || d > (RL + 2) * 256) continue;
        if (NRIM >= RIMMAX) continue;
        RIMI[NRIM] = (int16_t)(y * W + x);
        RIMX[NRIM] = (int16_t)dx;
        RIMY[NRIM] = (int16_t)dy;
        RIMD[NRIM] = (int16_t)d;
        for (int32_t s = 0; s < 4; s++) {
          const int32_t sx = dx + ((s & 1) * 128 - 64);
          const int32_t sy = dy + ((s >> 1) * 128 - 64);
          const int64_t q = (int64_t)sx * sx + (int64_t)sy * sy;
          const int64_t r2 = (int64_t)RL * RL * 65536;
          RIMZ[NRIM * 4 + s] = (int16_t)(q >= r2 ? -1 : ((int64_t)isqrt(r2 - q) * 16384) / (RL * 256));
        }
        NRIM++;
      }
    }
  }
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(curtainK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(launchK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(phaseK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(tiltK * 4096.0f), -4096, 4096);
}

// the four fissures run along x, 0.14 of the radius apart, bowed a little toward the pole's far side
static inline int32_t fissW(int32_t s, int32_t u) { return (s - 2) * 573 + 287 + ((((u * u) >> 12) * 1229) >> 12); }

static void newVent(int j) {
  jsV[j] = rndInt(4);
  ju[j] = rndInt(2253) - 1126;
  ja[j] = rndInt(4915) - 2457;
  jb[j] = rndInt(3277) - 1638;
  jw[j] = 64 + rndInt(192);
  jl[j] = 300 + rndInt(1500);
}

static void initWorld() {
  seed = rnd32() | 1u;
  es = rnd32() | 1u;
  for (int i = 0; i < N; i++) pt[i] = FREE;
  for (int i = 0; i < NPIX; i++) tl[i] = 0;
  for (int i = 0; i < HW * HH; i++) hl[i] = 0;
  // the rest as the JavaScript's newState() leaves it
  for (int s = 0; s < 4; s++) act[s] = 256;
  vsp = 190, wob = 0, acc = 0, cursor = 0, tacc = 0;
  for (int j = 0; j < JN; j++) newVent(j);
  pw = rndInt(1024) << 10;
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

// one grain from fissure s at u (4096ths of the radius along it), leaning a along the fissure and b across,
// at speed f (4096ths of the escape speed)
static void launch(int32_t s, int32_t u, int32_t a, int32_t b, int32_t f, int32_t size) {
  const int32_t w = fissW(s, u);
  const int32_t q = (u * u + w * w) >> 12;
  const int32_t y = YT[imin(1024, q)];
  const int32_t dx = u + a;
  const int32_t dz = w + b;
  const int32_t m2 = (dx * dx + y * y + dz * dz) >> 12;
  const int32_t inv = ISQ[clampI((m2 - 2048) >> 3, 0, 768)];
  const int32_t sp = (VESC * f) >> 12;
  const int32_t i = allocP();
  pt[i] = LIVE;
  ps[i] = (uint8_t)size;
  // a sixteenth of an LED above the ice
  px[i] = u * 289;
  py[i] = y * 289;
  pz[i] = w * 289;
  vx[i] = (((dx * inv) >> 12) * sp) >> 12;
  vy[i] = (((y * inv) >> 12) * sp) >> 12;
  vz[i] = (((dz * inv) >> 12) * sp) >> 12;
}

// the view and the Sun this step: V holds the turn about the pole (cos, sin), the pole's tip toward you (cos, sin),
// the Sun's direction (x, y, z, Q14), its bearing on the sky (cos, sin) and alpha in quarter degrees
static void view() {
  const int32_t u3 = (k3V + 4096) >> 1;
  const int32_t al = 2913 + ((((u3 * u3) >> 12) * 128166) >> 12);
  const int32_t psi = 340000 + ((sinP(pw) * 40000) >> 14);
  const int32_t sa = sinP(al);
  const int32_t scx = cosP(psi);
  const int32_t scy = sinP(psi);
  const int32_t tau = ((k4V * 203889) >> 12) + wob;
  V[0] = cosP(vph);
  V[1] = sinP(vph);
  V[2] = cosP(tau);
  V[3] = sinP(tau);
  V[4] = (sa * scx) >> 14;
  V[5] = (sa * scy) >> 14;
  V[6] = -cosP(al);
  V[7] = scx;
  V[8] = scy;
  V[9] = al / 728;
}

// add light v at (x, y) in 256ths of an LED to the four places round it on a grid w by h
static void splat(uint16_t* L, int32_t w, int32_t h, int32_t x, int32_t y, int32_t v) {
  const int32_t u = x - 128;
  const int32_t t = y - 128;
  const int32_t ix = u >> 8;
  const int32_t iy = t >> 8;
  if (ix < -1 || ix >= w || iy < -1 || iy >= h) return;
  const int32_t fx = u & 255;
  const int32_t fy = t & 255;
  const int32_t a = (v * (256 - fy)) >> 8;
  const int32_t c = (v * fy) >> 8;
  if (iy >= 0) {
    const int32_t o = iy * w + ix;
    if (ix >= 0) L[o] = (uint16_t)imin(65535, L[o] + ((a * (256 - fx)) >> 8));
    if (ix + 1 < w) L[o + 1] = (uint16_t)imin(65535, L[o + 1] + ((a * fx) >> 8));
  }
  if (iy + 1 < h) {
    const int32_t o = (iy + 1) * w + ix;
    if (ix >= 0) L[o] = (uint16_t)imin(65535, L[o] + ((c * (256 - fx)) >> 8));
    if (ix + 1 < w) L[o + 1] = (uint16_t)imin(65535, L[o + 1] + ((c * fx) >> 8));
  }
}

// the step's exposure: it fades, the faintest light going out, and each size's light is set for this view
static void expose() {
  view();
  const int32_t aq = V[9];
  // each size's light, its forward lobe read at alpha; the exposure opens as the Sun moves off the line
  const int32_t gain = 256 + imax(0, aq - 48) * 2;
  for (int b = 0; b < 8; b++) LW[b] = (((GW[b] * EXPT[imin(255, (aq * GD[b]) >> 8)]) >> 12) * gain) >> 8;
  for (int32_t o = 0; o < NPIX; o++) {
    if (tl[o] == 0) continue;
    const int32_t v = (tl[o] * FADE) >> 8;
    tl[o] = (uint16_t)(v < 4 ? 0 : v);
  }
  for (int32_t o = 0; o < HW * HH; o++) {
    if (hl[o] == 0) continue;
    const int32_t v = (hl[o] * FADE) >> 8;
    hl[o] = (uint16_t)(v < 2 ? 0 : v);
  }
}

static void step() {
  // each fissure opens and narrows by itself
  for (int s = 0; s < 4; s++) {
    act[s] += rndInt(41) - 20 + ((256 - act[s]) >> 6);
    act[s] = clampI(act[s], 40, 480);
  }
  // the view turns round the pole, sometimes faster and sometimes slower, and nods; the Sun wanders on the sky
  vsp += rndInt(9) - 4 - ((vsp - 190) >> 7);
  vsp = clampI(vsp, 40, 420);
  vph = (vph + vsp) & (PH - 1);
  pw = (pw + 157) & (PH - 1);
  wob += rndInt(61) - 30 - (wob >> 6);
  wob = clampI(wob, -3000, 3000);
  // vents die and others open
  for (int j = 0; j < JN; j++) {
    jl[j]--;
    if (jl[j] <= 0) newVent(j);
  }
  const int32_t pc = (k1V + 4096) >> 1;  // the share of grains from curtains, in 4096ths
  const int32_t b0 = 2050 + ((k2V * 400) >> 12);
  acc += 3400;
  while (acc >= 256) {
    acc -= 256;
    const uint32_t r = nextR();
    const int32_t size = (int32_t)(r & 255);
    // small grains leave faster
    const int32_t spread = 200 + (((255 - size) * 900) >> 8);
    const int32_t f = b0 + ((((int32_t)((r >> 8) & 4095)) * spread) >> 12);
    const uint32_t r2 = nextR();
    if ((int32_t)((r2 >> 20) & 4095) < pc) {
      const int32_t s = (int32_t)(r2 & 3);
      if ((int32_t)((r2 >> 2) & 511) >= act[s]) continue;
      const int32_t u = ((((int32_t)((r2 >> 11) & 2047)) * 9) >> 3) - 1152;
      const uint32_t r3 = nextR();
      const int32_t a = (((int32_t)(r3 & 4095) - 2048) * (800 + ((size * 800) >> 8))) >> 11;
      const int32_t b = (int32_t)((r3 >> 12) & 255) - 128;
      launch(s, u, a, b, f, size);
    } else {
      const int32_t j = (int32_t)((r2 >> 8) % JN);
      if ((int32_t)((r2 >> 2) & 511) >= ((jw[j] * act[jsV[j]]) >> 8)) continue;
      const uint32_t r3 = nextR();
      const int32_t a = ja[j] + (((int32_t)(r3 & 1023) - 512) >> 3);
      const int32_t b = jb[j] + (((int32_t)((r3 >> 10) & 1023) - 512) >> 3);
      launch(jsV[j], ju[j], a, b, f, size);
    }
  }
  // the exposure fades; then each grain falls and moves, and adds its light where the Sun reaches it and the moon
  // does not hide it
  expose();
  const int32_t cf = V[0];
  const int32_t sf = V[1];
  const int32_t ct = V[2];
  const int32_t stt = V[3];
  const int32_t sx = V[4];
  const int32_t sy = V[5];
  const int32_t sz = V[6];
  for (int32_t i = 0; i < N; i++) {
    if (pt[i] == FREE) continue;
    const int32_t x6 = px[i] >> 10;
    const int32_t y6 = py[i] >> 10;
    const int32_t z6 = pz[i] >> 10;
    const int32_t r2 = x6 * x6 + y6 * y6 + z6 * z6;
    if (r2 < R2Q12) {
      pt[i] = FREE;
      continue;
    }
    const int32_t bin = imin(4096, r2 >> 14);
    const int32_t k = KT[bin] + (((KT[bin + 1] - KT[bin]) * ((r2 >> 6) & 255)) >> 8);
    vx[i] -= (k * (px[i] >> 8)) >> 16;
    vy[i] -= (k * (py[i] >> 8)) >> 16;
    vz[i] -= (k * (pz[i] >> 8)) >> 16;
    px[i] += vx[i];
    py[i] += vy[i];
    pz[i] += vz[i];
    const int32_t ax = px[i] >> 16;
    const int32_t az = pz[i] >> 16;
    const int32_t ay = py[i] >> 16;
    // gone out of the sides, or so high and still climbing that it will not be back in view for a long while
    if (ax > 50 || ax < -50 || az > 50 || az < -50 || ay < -50 || (ay > 112 && vy[i] > 0)) {
      pt[i] = FREE;
      continue;
    }
    const int32_t x8 = px[i] >> 8;
    const int32_t y8 = py[i] >> 8;
    const int32_t z8 = pz[i] >> 8;
    const int32_t X = (x8 * cf + z8 * sf) >> 14;
    const int32_t Z1 = (z8 * cf - x8 * sf) >> 14;
    const int32_t Y = (y8 * ct - Z1 * stt) >> 14;
    const int32_t Z = (y8 * stt + Z1 * ct) >> 14;
    const int32_t X6 = X >> 2;
    const int32_t Y6 = Y >> 2;
    const int32_t Z6 = Z >> 2;
    const int32_t q2 = X6 * X6 + Y6 * Y6;
    // behind the moon, or in its shadow; the tests are joined without branches, since either way goes about as
    // often as the other and a guessed branch is the slow part here
    const int32_t p = (X6 * sx + Y6 * sy + Z6 * sz) >> 14;
    const bool behind = (Z < 0) & (q2 < R6SQ);
    const bool shadow = (p < 0) & (q2 + Z6 * Z6 - p * p < R6SQ);
    if (behind | shadow) continue;
    const int32_t b = ps[i] >> 5;
    const int32_t fine = b < 3 ? 1 : 0;
    splat(fine ? hl : tl, fine ? HW : W, fine ? HH : H, (CX + X) >> fine, (CY - Y) >> fine, LW[b]);
  }
}

static bool ready() {
  return pt && ps && px && py && pz && vx && vy && vz && tl && hl && LT && LS && RIMI && RIMX && RIMY && RIMD && RIMZ;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &curtainK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &launchK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &phaseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
    // the first view looks along the fissures, so the curtains open as jets
    vph = 233000 + rndInt(1024) * 57;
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
  view();
  const int32_t sx = V[4];
  const int32_t sy = V[5];
  const int32_t sz = V[6];
  const int32_t scx = V[7];
  const int32_t scy = V[8];
  const int32_t aq = V[9];
  // the big grains' exposure, and each lit cell of the fine grains' grid spread over the four by four LEDs round
  // it, a ninth of its light weighted 9, 3 or 1 as the LED sits in the cell, beside it or across its corner
  memcpy(LT, tl, NPIX * sizeof(uint16_t));
  memset(LS, 0, NPIX * sizeof(uint16_t));
  for (int32_t c = 0; c < HW * HH; c++) {
    const int32_t v = hl[c];
    if (v == 0) continue;
    const int32_t cx = c & 31;
    const int32_t cy = c >> 5;
    const int32_t x0 = (cx << 1) - 1;
    const int32_t y0 = (cy << 1) - 1;
    if (cx > 0 && cx < HW - 1 && cy > 0 && cy < HH - 1) {
      // away from the edges all sixteen LEDs are on the panel
      const int32_t a = v >> 4;
      const int32_t b = (v * 3) >> 4;
      const int32_t d = (v * 9) >> 4;
      int32_t o = y0 * W + x0;
      LS[o] = (uint16_t)imin(65535, LS[o] + a);
      LS[o + 1] = (uint16_t)imin(65535, LS[o + 1] + b);
      LS[o + 2] = (uint16_t)imin(65535, LS[o + 2] + b);
      LS[o + 3] = (uint16_t)imin(65535, LS[o + 3] + a);
      for (int32_t j = 1; j < 3; j++) {
        o += W;
        LS[o] = (uint16_t)imin(65535, LS[o] + b);
        LS[o + 1] = (uint16_t)imin(65535, LS[o + 1] + d);
        LS[o + 2] = (uint16_t)imin(65535, LS[o + 2] + d);
        LS[o + 3] = (uint16_t)imin(65535, LS[o + 3] + b);
      }
      o += W;
      LS[o] = (uint16_t)imin(65535, LS[o] + a);
      LS[o + 1] = (uint16_t)imin(65535, LS[o + 1] + b);
      LS[o + 2] = (uint16_t)imin(65535, LS[o + 2] + b);
      LS[o + 3] = (uint16_t)imin(65535, LS[o + 3] + a);
      continue;
    }
    for (int32_t j = 0; j < 4; j++) {
      const int32_t y = y0 + j;
      if (y < 0 || y >= H) continue;
      const int32_t vy = (j == 0 || j == 3) ? v : v * 3;
      for (int32_t i = 0; i < 4; i++) {
        const int32_t x = x0 + i;
        if (x < 0 || x >= W) continue;
        const int32_t o = y * W + x;
        LS[o] = (uint16_t)imin(65535, LS[o] + (((i == 0 || i == 3) ? vy : vy * 3) >> 4));
      }
    }
  }
  // the rim: the ice the Sun reaches over the limb, and a hair of light from the haze just outside it; the ice is
  // lit only outside R cos alpha, so the LEDs inside that less two are skipped
  const int32_t hz = 60 + ((EXPT[imin(255, (aq * 80) >> 8)] * 260) >> 12);
  const int32_t din = ((RL * -sz) >> 6) - 512;
  for (int32_t k = 0; k < NRIM; k++) {
    const int32_t d = RIMD[k];
    const int32_t e = d - RL * 256;
    if (d < din && e <= -128) continue;
    const int32_t o = RIMI[k];
    const int32_t dx = RIMX[k];
    const int32_t dy = RIMY[k];
    int32_t lit = 0;
    for (int32_t s = 0; s < 4; s++) {
      const int32_t nz = RIMZ[k * 4 + s];
      if (nz < 0) continue;
      const int32_t sxx = dx + ((s & 1) * 128 - 64);
      const int32_t syy = dy + ((s >> 1) * 128 - 64);
      // n . S in Q14, with n = (x / R, y / R, nz)
      const int32_t ns = (sxx * sx + syy * sy) / (RL * 256) + ((nz * sz) >> 14);
      if (ns > 0) lit += ns;
    }
    int32_t v = (lit * 3) >> 6;
    // the haze: a thin ring just past the limb, brightest toward the Sun and toward the pole
    if (e > -128 && e < 512) {
      const int32_t c = ((dx * scx + dy * scy) / d) >> 6;  // toward the Sun, the cosine in 256ths
      const int32_t fall = e < 0 ? 256 + e * 2 : imax(0, 256 - (e >> 1));
      const int32_t up = imax(0, c) + imax(0, (dy * 256) / d) + 40;
      v += (((fall * up) >> 8) * hz) >> 8;
    }
    if (v > 0) LT[o] = (uint16_t)imin(65535, LT[o] + v);
  }
  // most of the panel is black sky, so only lit LEDs are written
  PFCanvas::clear();
  for (int32_t o = 0; o < NPIX; o++) {
    const int32_t t = LT[o];
    const int32_t f = LS[o];
    if ((t | f) == 0) continue;
    const int32_t r = imin(4095, (t * 250 + f * 150) >> 8);
    const int32_t g = imin(4095, (t * 240 + f * 190) >> 8);
    const int32_t b = imin(4095, (t * 222 + f * 255) >> 8);
    PFCanvas::setPixel(o & 63, o >> 6, TONE[r], TONE[g], TONE[b]);
  }
  PFCanvas::present();
}
}  // namespace PhantomJets
