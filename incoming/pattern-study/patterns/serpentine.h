// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Serpentine
// Author:  patternflow-lab
// Lineage: Loie Fuller's Serpentine Dance (1891-92), a skirt of silk lifted on wands under coloured stage light; the silk here is a tension-only Verlet mesh, original code, pattern round 494.
// Twin:    incoming/pattern-study/patterns/serpentine.js (the JavaScript is the source of truth)
//
// The device's copy of Serpentine, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 30 a second, moves 360 knots of silk by Verlet, finds each
// one's normal with one division and takes away its speed across the cloth,
// then twice over shortens the 720 links that are too long, with a
// multiplication where a division would be. A frame carries each knot on by
// its speed, lights it by three lamps from two tables, and lays each of the
// 360 mesh cells down as points no more than three LEDs apart, each a two by two
// splat into a light buffer of half the panel's size. Each LED row then blends
// two rows of that buffer, and each LED two of its cells, and goes through a
// tone table with one division. An LED with no silk on it only shows the
// wash on the cloth behind her: two colours toned once at the row's ends and
// blended across it, and a black LED is never written, the frame starts clear.
// setup() builds the sine, lamp and tone tables and allocates the buffer and
// the mesh, 47 KB, once. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Serpentine {
const char* NAME = "Serpentine";
const char* const KNOB_LABELS[4] = {"Figure", "Wands", "Drape", "Lamps"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TW = 32;       // the light is gathered at half size
constexpr int32_t TH = 64;
constexpr int32_t TICK = 33333;  // microseconds a step, 30 a second
constexpr int32_t NA = 36;       // spokes
constexpr int32_t NR = 11;       // rings, the neck ring first
constexpr int32_t N = NA * NR;
constexpr int32_t ONE = 1024;    // an LED
constexpr int32_t R0 = 3 * ONE;  // the neck ring's radius
constexpr int32_t DR = 7066;     // between rings, 6.9 LEDs, so the silk is 72 LEDs from neck to hem
constexpr int32_t RH = 2;        // the ring where the hand holds the wand
constexpr int32_t FY = 121;      // the floor's first row
constexpr int32_t YMAX = FY * ONE - 512;  // lowest a knot goes
constexpr int32_t NECKY = 52 * ONE;  // her neck, as she stands, and she rises and sinks 7 LEDs either side of it
constexpr int32_t ITER = 2;      // passes over the links a step
constexpr int32_t PRE = 150;     // steps before the first frame
constexpr int32_t AMB = 260;     // light the silk scatters whatever way it faces, of 4096
constexpr int32_t LIM = 200 * ONE;  // nothing goes further than this from the panel
constexpr int32_t VMAX = 32 * ONE;  // nor faster than this a step
constexpr int32_t NT = 2048;

float figureK = 0.0f, wandsK = 2.0f, drapeK = 0.0f, lampsK = 0.06f;  // where the Lab opens them

// the colour wheel the gels are cut from: red, amber, green, teal, blue, violet, and back to red
static const int32_t WHEEL[6][3] = {{255, 50, 20}, {255, 160, 20}, {130, 235, 40}, {20, 210, 200}, {50, 90, 255}, {190, 40, 255}};

static int16_t SIN[4096];
static int32_t LC[NR], KC[NR], QA[NR];
static int32_t KR = 0;
static int16_t SPOKE[NA];
static int16_t FL[NT], FD4[NT];
static int16_t TK[4096];  // the tone over the light at the top of each step of it, 2^22nds
static int32_t INV[80];
static int32_t FR[81];
// the half-size columns each row was touched in; a row nothing touched runs from TW back to -1
static int32_t LX0[TH], LX1[TH];
static int32_t SPAN[2];
static int32_t TB[6];  // the cloth behind her at the row's two ends, as the panel shows it
// a blended row of the half-size light, and the row the floor mirrors, each with a dark cell either end
static int32_t RBP[(TW + 2) * 3], RMP[(TW + 2) * 3];
static int32_t* const RB = RBP + 3;
static int32_t* const RM = RMP + 3;
static int32_t HEAD[11 * 9 * 3];
static int32_t LP[9], LCOL[9];
static int32_t DV[3];

static uint32_t* ACC = nullptr;  // the frame's light, half size
static int32_t* MESH = nullptr;  // knots, last places, normals, drawn places and light
static int32_t *X_, *Y_, *Z_, *PX, *PY, *PZ, *NX_, *NY_, *NZ_, *EX, *EY, *EZ, *CR;

static int32_t tx[NR * 2], ty[NR * 2], tz[NR * 2], tw[NR];
static int32_t hue = 0, hueT = 0, huet = 0;  // the gels on the wheel, of 65536, where they go, and the next cue
static int32_t off[2], offT[2], offt[2];      // each side lamp's way round the wheel from the front one, of 4096

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t ph = 0, pv = 0, om = 6000000, omT = 6000000;
static int32_t fig = 0, figT = 0, amp = 4096, ampT = 4096, trav = 0, travT = 0, nextT = 0;
static int32_t yaw = 0, yawT = 0;
static int32_t ny = NECKY, nyT = NECKY;  // her neck's height
static int32_t skew = 0, skewT = 0;  // how far her left arm runs behind her right, 4096ths of a turn  // which way she faces, 4096ths of a turn from the stalls
static int32_t eV = 4096, eT = 4096, restT = 0, hold = 0, vdir = 1;
static int32_t restA = 1300;  // where the wands rest, 4096ths of a turn from straight down
static int32_t lv[3], lvT[3], lt[3];
static int32_t wash = 0, washT = 0, washt = 0;  // how far the wash on the cloth behind her stands from the lamps, LEDs in 1024ths  // each lamp's level, of 4096, where it is going, and steps until it goes somewhere else

static bool ready() { return ACC && MESH; }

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
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t S(int32_t a) { return SIN[a & 4095]; }
static inline int32_t C(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t res = 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)n)) & ~1);  // the highest power of four not above n
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(figureK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(wandsK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(drapeK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(lampsK * 4096.0f)));
}

// her aims: how fast, which way of the figure, how wide, where she stands
static void aim() {
  omT = 5000000 + rndInt(2000000);
  figT = rndInt(4801) - 2400;
  ampT = 2600 + rndInt(2101);
  travT = (rndInt(37) - 18) * ONE;
  yawT = rndInt(1801) - 900;
  nyT = NECKY + (rndInt(15) - 7) * ONE;
  skewT = rndInt(1025) - 512;
  nextT = 90 + rndInt(181);
}

// the way a wand points, Q14, x out to its own side, y up, z toward us
static void wandDir(int32_t side) {
  const int32_t f = clampi(k1V + fig, -4096, 4096);
  const int32_t pa = (ph >> 16) + (side > 0 ? 0 : skew);
  const int32_t sp = S(pa);
  const int32_t cp = C(pa);
  const int32_t s2 = S(pa * 2);
  // wings: both beat up and down
  const int32_t wa = 1200 + ((((720 * amp) >> 12) * sp) >> 14);
  const int32_t wb = (163 * s2) >> 14;
  const int32_t x1 = (S(wa) * C(wb)) >> 14;
  const int32_t y1 = -((C(wa) * C(wb)) >> 14);
  const int32_t z1 = S(wb);
  // lily: mirrored circles tipped forward at the top
  const int32_t la = 1560 + ((((560 * amp) >> 12) * sp) >> 14);
  const int32_t lb = (((587 * amp) >> 12) * cp) >> 14;
  const int32_t x2 = (S(la) * C(lb)) >> 14;
  const int32_t y2 = -((C(la) * C(lb)) >> 14);
  const int32_t z2 = S(lb);
  // spiral: both round her the same way, held up and out
  const int32_t al = ((pv >> 16) + (side > 0 ? 0 : 2048)) & 4095;
  const int32_t th = 1369;
  const int32_t x3 = side * ((S(th) * C(al)) >> 14);
  const int32_t y3 = -C(th);
  const int32_t z3 = (S(th) * S(al)) >> 14;
  int32_t dx, dy, dz;
  if (f <= 0) {
    const int32_t u = f + 4096;
    dx = (x1 * (4096 - u) + x2 * u) >> 12;
    dy = (y1 * (4096 - u) + y2 * u) >> 12;
    dz = (z1 * (4096 - u) + z2 * u) >> 12;
  } else {
    dx = (x2 * (4096 - f) + x3 * f) >> 12;
    dy = (y2 * (4096 - f) + y3 * f) >> 12;
    dz = (z2 * (4096 - f) + z3 * f) >> 12;
  }
  // at rest the wands hang down and a little out
  const int32_t e = eV;
  dx = (dx * e + S(restA) * (4096 - e)) >> 12;
  dy = (dy * e - C(restA) * (4096 - e)) >> 12;
  dz = (dz * e) >> 12;
  const int32_t nl = isqrt(dx * dx + dy * dy + dz * dz);
  if (nl == 0) {
    DV[0] = 16384;
    DV[1] = 0;
    DV[2] = 0;
    return;
  }
  DV[0] = (dx * 16384) / nl;
  DV[1] = (dy * 16384) / nl;
  DV[2] = (dz * 16384) / nl;
}

static void targets() {
  const int32_t nx = 32 * ONE + trav;
  const int32_t cy = C(yaw);
  const int32_t sy = S(yaw);
  // the neck ring, turned with her
  for (int32_t a = 0; a < NA; a++) {
    X_[a] = nx + ((R0 * C(SPOKE[a] + yaw)) >> 14);
    Y_[a] = ny;
    Z_[a] = (R0 * S(SPOKE[a] + yaw)) >> 14;
  }
  // the wands, from the shoulders
  const int32_t reach = DR + ((k2V * 9 * (DR >> 4)) >> 9);  // one ring at 0, ten at 4
  for (int32_t s = 0; s < 2; s++) {
    const int32_t side = s == 0 ? 1 : -1;
    wandDir(side);
    // her shoulder and the wand, turned the way she faces
    const int32_t shx = nx + ((side * 5 * ONE * cy) >> 14);
    const int32_t shy = ny + 2 * ONE;
    const int32_t shz = (side * 5 * ONE * sy) >> 14;
    const int32_t wx = side * DV[0];
    const int32_t rx = (wx * cy - DV[2] * sy) >> 14;
    const int32_t rz = (wx * sy + DV[2] * cy) >> 14;
    for (int32_t r = RH; r < NR; r++) {
      const int32_t L = (r - RH + 1) * DR;
      const int32_t k = s * NR + r;
      tx[k] = shx + ((rx * L) >> 14);
      ty[k] = shy - ((DV[1] * L) >> 14);
      tz[k] = shz + ((rz * L) >> 14);
    }
  }
  for (int32_t r = 0; r < NR; r++) tw[r] = r < RH ? 0 : clampi(((reach - (r - RH) * DR) * 256) / DR, 0, 256);
}

static void pin() {
  for (int32_t s = 0; s < 2; s++) {
    const int32_t a = s == 0 ? 0 : NA >> 1;
    for (int32_t r = RH; r < NR; r++) {
      const int32_t w = tw[r];
      if (w == 0) continue;
      const int32_t i = r * NA + a;
      const int32_t k = s * NR + r;
      X_[i] += ((tx[k] - X_[i]) * w) >> 8;
      Y_[i] += ((ty[k] - Y_[i]) * w) >> 8;
      Z_[i] += ((tz[k] - Z_[i]) * w) >> 8;
    }
  }
}

// a knot's normal from its neighbours round and along its spoke, Q12, its length taken without a root
static void normalAt(int32_t a, int32_t r) {
  const int32_t i = r * NA + a;
  const int32_t al = r * NA + (a > 0 ? a - 1 : NA - 1);
  const int32_t ar = r * NA + (a < NA - 1 ? a + 1 : 0);
  const int32_t ru = (r > 0 ? r - 1 : r) * NA + a;
  const int32_t rd = (r < NR - 1 ? r + 1 : r) * NA + a;
  const int32_t ex = clampi(X_[ar] - X_[al], -16384, 16384);
  const int32_t ey = clampi(Y_[ar] - Y_[al], -16384, 16384);
  const int32_t ez = clampi(Z_[ar] - Z_[al], -16384, 16384);
  const int32_t fx = clampi(X_[rd] - X_[ru], -16384, 16384);
  const int32_t fy = clampi(Y_[rd] - Y_[ru], -16384, 16384);
  const int32_t fz = clampi(Z_[rd] - Z_[ru], -16384, 16384);
  int32_t nx = ey * fz - ez * fy;
  int32_t ny = ez * fx - ex * fz;
  int32_t nz = ex * fy - ey * fx;
  int32_t ax = nx < 0 ? -nx : nx;
  int32_t ay = ny < 0 ? -ny : ny;
  int32_t az = nz < 0 ? -nz : nz;
  const int32_t m = ax > ay ? (ax > az ? ax : az) : ay > az ? ay : az;
  if (m == 0) {
    NX_[i] = 0;
    NY_[i] = 0;
    NZ_[i] = 4096;
    return;
  }
  // bring the largest part to 14 bits
  const int32_t b = 32 - __builtin_clz((uint32_t)m);
  if (b > 14) {
    nx >>= b - 14;
    ny >>= b - 14;
    nz >>= b - 14;
    ax >>= b - 14;
    ay >>= b - 14;
    az >>= b - 14;
  } else if (b < 14) {
    const int32_t k = 1 << (14 - b);
    nx *= k;
    ny *= k;
    nz *= k;
    ax *= k;
    ay *= k;
    az *= k;
  }
  // the length: the largest part, 11/32 of the middle one and 1/4 of the least
  int32_t hi = ax, mid = ay, lo = az, t;
  if (mid > hi) {
    t = hi;
    hi = mid;
    mid = t;
  }
  if (lo > hi) {
    t = hi;
    hi = lo;
    lo = t;
  }
  if (lo > mid) {
    t = mid;
    mid = lo;
    lo = t;
  }
  const int32_t len = hi + ((mid * 11) >> 5) + (lo >> 2);
  const int32_t inv = 268435456 / len;
  NX_[i] = (nx * inv) >> 16;
  NY_[i] = (ny * inv) >> 16;
  NZ_[i] = (nz * inv) >> 16;
}

static inline void link(int32_t i, int32_t j, int32_t L2, int32_t K, bool fixI) {
  const int32_t dx = clampi(X_[j] - X_[i], -16384, 16384);
  const int32_t dy = clampi(Y_[j] - Y_[i], -16384, 16384);
  const int32_t dz = clampi(Z_[j] - Z_[i], -16384, 16384);
  const int32_t d2 = dx * dx + dy * dy + dz * dz;
  if (d2 <= L2) return;
  // the share of the stretch to take up, Q11: (d² - L²) / 2L², at most a half
  const int32_t f = imin(1024, (((d2 - L2) >> 12) * K) >> 10);
  if (fixI) {
    X_[j] -= (dx * f) >> 11;
    Y_[j] -= (dy * f) >> 11;
    Z_[j] -= (dz * f) >> 11;
    return;
  }
  const int32_t hx = (dx * f) >> 12;
  const int32_t hy = (dy * f) >> 12;
  const int32_t hz = (dz * f) >> 12;
  X_[i] += hx;
  Y_[i] += hy;
  Z_[i] += hz;
  X_[j] -= hx;
  Y_[j] -= hy;
  Z_[j] -= hz;
}

static void step() {
  // her aims and her rests
  if (--nextT <= 0) aim();
  if (hold > 0) {
    if (--hold == 0) {
      eT = 4096;
      restT = 1050 + rndInt(1351);
    }
  } else if (--restT <= 0) {
    eT = 0;
    restA = 500 + rndInt(1101);
    hold = 75 + rndInt(91);
    restT = 1 << 30;
    if (rndInt(2) == 0) vdir = -vdir;
  }
  om += (omT - om) >> 6;
  fig += (figT - fig) >> 7;
  amp += (ampT - amp) >> 7;
  trav += (travT - trav) >> 8;
  yaw += (yawT - yaw) >> 7;
  ny += (nyT - ny) >> 8;
  skew += (skewT - skew) >> 7;
  eV += (eT - eV) >> 5;
  ph = (ph + om) & 0xfffffff;
  pv = (pv + vdir * ((om * 13) >> 4)) & 0xfffffff;
  for (int32_t l = 0; l < 3; l++) {
    // each lamp is brought up or down on its own cue
    if (--lt[l] <= 0) {
      lvT[l] = 1300 + rndInt(2797);
      lt[l] = 120 + rndInt(301);
    }
    lv[l] += (lvT[l] - lv[l]) >> 6;
  }
  // the gels creep round the wheel, and on a cue all three cross 30 to 60 degrees further together;
  // about two thirds of a turn in four minutes, so no colour comes back within them
  hueT = (hueT + 3) & 0xffff;
  if (--huet <= 0) {
    hueT = (hueT + 5461 + rndInt(5462)) & 0xffff;
    huet = 1500 + rndInt(1201);
  }
  // and each side lamp moves nearer the front one or further round on cues of its own
  for (int32_t i = 0; i < 2; i++) {
    if (--offt[i] <= 0) {
      offT[i] = 683 + rndInt(1366);
      offt[i] = 240 + rndInt(301);
    }
    off[i] += (offT[i] - off[i]) >> 6;
  }
  hue = (hue + (((hueT - hue) & 0xffff) >> 6)) & 0xffff;
  if (--washt <= 0) {
    washT = (rndInt(61) - 30) * ONE;
    washt = 150 + rndInt(301);
  }
  wash += (washT - wash) >> 6;

  targets();
  // weight and air, by Drape: gauze at -1, satin at 1
  const int32_t drag = 371 - ((k3V * 175) >> 12);  // of 4096 a step
  const int32_t grav = 52 + ((k3V * 44) >> 12);    // 1024ths of an LED a step a step
  const int32_t cn = 2695 - ((k3V * 1050) >> 12);  // speed across the cloth taken away, of 4096
  for (int32_t i = NA; i < N; i++) {
    int32_t vx = X_[i] - PX[i];
    int32_t vy = Y_[i] - PY[i];
    int32_t vz = Z_[i] - PZ[i];
    vx = clampi(vx - ((vx * drag) >> 12), -VMAX, VMAX);
    vy = clampi(vy - ((vy * drag) >> 12), -VMAX, VMAX);
    vz = clampi(vz - ((vz * drag) >> 12), -VMAX, VMAX);
    PX[i] = X_[i];
    PY[i] = Y_[i];
    PZ[i] = Z_[i];
    X_[i] = clampi(X_[i] + vx, -LIM, LIM);
    Y_[i] = clampi(Y_[i] + vy + grav, -LIM, LIM);
    Z_[i] = clampi(Z_[i] + vz, -LIM, LIM);
  }
  // the air the silk pushes on; the normals also light the next frames
  for (int32_t r = 0; r < NR; r++)
    for (int32_t a = 0; a < NA; a++) normalAt(a, r);
  for (int32_t i = NA; i < N; i++) {
    const int32_t vx = X_[i] - PX[i];
    const int32_t vy = Y_[i] - PY[i];
    const int32_t vz = Z_[i] - PZ[i];
    const int32_t vn = (vx * NX_[i] + vy * NY_[i] + vz * NZ_[i]) >> 12;
    const int32_t dv = (vn * cn) >> 12;
    X_[i] -= (dv * NX_[i]) >> 12;
    Y_[i] -= (dv * NY_[i]) >> 12;
    Z_[i] -= (dv * NZ_[i]) >> 12;
  }
  pin();
  const int32_t dr2 = DR * DR;
  for (int32_t it = 0; it < ITER; it++) {
    for (int32_t r = 0; r < NR; r++) {
      const int32_t lc2 = LC[r] * LC[r];
      const int32_t kc = KC[r];
      const int32_t row = r * NA;
      for (int32_t a = 0; a < NA; a++) {
        const int32_t i = row + a;
        if (r > 0) link(i, a < NA - 1 ? i + 1 : row, lc2, kc, false);
        if (r + 1 < NR) link(i, i + NA, dr2, KR, r == 0);
      }
    }
    pin();
  }
  for (int32_t i = NA; i < N; i++) {
    if (Y_[i] > YMAX) {
      Y_[i] = YMAX;
      PX[i] = X_[i] - ((X_[i] - PX[i]) >> 1);
      PZ[i] = Z_[i] - ((Z_[i] - PZ[i]) >> 1);
    }
  }
}

static void begin() {
  seed = rnd32() | 1u;
  ph = (int32_t)(nextR() & 0xfffffff);
  pv = (int32_t)(nextR() & 0xfffffff);
  for (int32_t l = 0; l < 3; l++) {
    lv[l] = lvT[l] = 2600 + rndInt(1497);
    lt[l] = 150 + rndInt(451);
  }
  hue = hueT = rndInt(65536);
  huet = 1500 + rndInt(1201);
  for (int32_t i = 0; i < 2; i++) {
    off[i] = offT[i] = 683 + rndInt(1366);
    offt[i] = 240 + rndInt(301);
  }
  restA = 1300;
  wash = washT = washt = 0;
  vdir = rndInt(2) == 0 ? 1 : -1;
  aim();
  om = omT;
  fig = figT;
  amp = ampT;
  trav = travT;
  yaw = yawT;
  ny = nyT;
  skew = skewT;
  eV = 4096;
  eT = 4096;
  hold = 0;
  restT = 600 + rndInt(1201);
  targets();
  for (int32_t r = 0; r < NR; r++) {
    for (int32_t a = 0; a < NA; a++) {
      const int32_t i = r * NA + a;
      const int32_t rr = R0 + r * 1400;
      X_[i] = PX[i] = 32 * ONE + trav + ((rr * C(SPOKE[a] + yaw)) >> 14);
      Y_[i] = PY[i] = imin(YMAX, ny + r * 5200);
      Z_[i] = PZ[i] = (rr * S(SPOKE[a] + yaw)) >> 14;
    }
  }
  for (int32_t s = 0; s < PRE; s++) step();
}

// -------- drawing --------

// a colour at h, 4096ths of the way round the wheel, into LCOL at o, times the lamp's level
static void gelAt(int32_t h, int32_t lvl, int32_t o) {
  const int32_t p = (h & 4095) * 6;
  const int32_t k = p >> 12;
  const int32_t u = p & 4095;
  const int32_t* a = WHEEL[k];
  const int32_t* b = WHEEL[k == 5 ? 0 : k + 1];
  for (int32_t c = 0; c < 3; c++) LCOL[o + c] = (((a[c] * (4096 - u) + b[c] * u) >> 12) * lvl) >> 12;
}

static void lamps() {
  const int32_t k4 = k4V;
  // in LEDs: all three rise together, from under the glass floor at -1 to the flies at 1
  const int32_t ly = k4 < 0 ? 84 - ((k4 * 44) >> 12) : 84 - ((k4 * 76) >> 12);
  // under the floor they also come in under her, so the light climbs the silk from its hem
  const int32_t kd = k4 < 0 ? -k4 : 0;
  LP[0] = 32;
  LP[1] = ly;
  LP[2] = 36 - ((kd * 28) >> 12);
  LP[3] = -12 + ((kd * 22) >> 12);
  LP[4] = ly;
  LP[5] = 16 - ((kd * 10) >> 12);
  LP[6] = 76 - ((kd * 22) >> 12);
  LP[7] = ly;
  LP[8] = LP[5];
  // the front lamp at the colour of the cue, the left one a little before it on the wheel, the right one after
  const int32_t h = hue >> 4;
  gelAt(h, lv[0], 0);
  gelAt(h - off[0], lv[1], 3);
  gelAt(h + off[1], lv[2], 6);
}

// carry each knot on from the last step by the part of a step since it, and light it
static void lightKnots() {
  const int32_t fq = (tacc << 8) / TICK;  // of 256
  // gauze lets the lamps through whichever way it faces; satin keeps them on its face and shines
  const int32_t amb = AMB - ((k3V * 180) >> 12);
  const int32_t gl = k3V > 0 ? k3V : 0;
  const int32_t body = 4096 - (((k3V < 0 ? -k3V : 0) * 1400) >> 12); // and gauze is thin
  for (int32_t i = 0; i < N; i++) {
    const int32_t ex = X_[i] + (((X_[i] - PX[i]) * fq) >> 8);
    const int32_t ey = Y_[i] + (((Y_[i] - PY[i]) * fq) >> 8);
    const int32_t ez = Z_[i] + (((Z_[i] - PZ[i]) * fq) >> 8);
    EX[i] = ex;
    EY[i] = ey;
    EZ[i] = ez;
    const int32_t nx = NX_[i];
    const int32_t ny = NY_[i];
    const int32_t nz = NZ_[i];
    const int32_t qx = ex >> 10;
    const int32_t qy = ey >> 10;
    const int32_t qz = ez >> 10;
    int32_t cr = 0, cg = 0, cb = 0;
    for (int32_t l = 0; l < 3; l++) {
      const int32_t lx = LP[l * 3] - qx;
      const int32_t ly = LP[l * 3 + 1] - qy;
      const int32_t lz = LP[l * 3 + 2] - qz;
      const int32_t d2 = lx * lx + ly * ly + lz * lz;
      const int32_t t = imin(NT - 1, d2 >> 4);
      int32_t dot = nx * lx + ny * ly + nz * lz;
      if (dot < 0) dot = -dot;
      const int32_t s = ((dot >> 6) * FD4[t]) >> 10;
      int32_t sh = imin(4096, s);
      sh += (((sh * sh) >> 12) * gl) >> 12;
      const int32_t v = (FL[t] * amb + sh * (4096 - amb)) >> 12;
      cr += LCOL[l * 3] * v;
      cg += LCOL[l * 3 + 1] * v;
      cb += LCOL[l * 3 + 2] * v;
    }
    CR[i * 3] = ((cr >> 12) * body) >> 12;
    CR[i * 3 + 1] = ((cg >> 12) * body) >> 12;
    CR[i * 3 + 2] = ((cb >> 12) * body) >> 12;
  }
}

// her head above the silk, a little skin the front lamp finds, in the panel's own LEDs
static void head() {
  const int32_t hx = 32 * ONE + trav;
  const int32_t hy = ny - 5 * ONE;
  const int32_t y0 = (hy >> 10) - 5;
  const int32_t x0 = (hx >> 10) - 4;
  // lit from the front lamp's side: from below with the lamps on the stage, from above with them in the flies
  const int32_t dir = clampi((LP[1] * ONE - hy) >> 10, -16, 16);
  for (int32_t j = 0; j < 11; j++) {
    const int32_t dy = (((y0 + j) * ONE + 512 - hy) * 7) >> 3;
    const int32_t sh = clampi(150 + (((((y0 + j) * ONE + 512 - hy) >> 5) * dir) >> 3), 20, 256);
    for (int32_t i = 0; i < 9; i++) {
      const int32_t dx = (x0 + i) * ONE + 512 - hx;
      const int32_t d2 = ((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) >> 4;
      const int32_t v = (clampi(((2900 - d2) * 256) / 1800, 0, 256) * sh) >> 8;
      const int32_t p = (j * 9 + i) * 3;
      HEAD[p] = v * ((LCOL[0] * 3 + 255 * 2) >> 2);
      HEAD[p + 1] = v * ((LCOL[1] * 3 + 170 * 2) >> 2);
      HEAD[p + 2] = v * ((LCOL[2] * 3 + 130 * 2) >> 2);
    }
  }
}

static inline int32_t oct(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx;
  const int32_t ay = dy < 0 ? -dy : dy;
  return ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
}

// each cell as points no more than three LEDs apart, each a two by two splat into the half-size light
static void layCells() {
  for (int32_t r = 0; r + 1 < NR; r++) {
    const int32_t qa = QA[r];
    for (int32_t a = 0; a < NA; a++) {
      const int32_t i00 = r * NA + a;
      const int32_t i10 = a < NA - 1 ? i00 + 1 : r * NA;
      const int32_t i01 = i00 + NA;
      const int32_t i11 = i10 + NA;
      // in 1024ths of a half-size cell, from its corner
      const int32_t x00 = (EX[i00] >> 1) - 512, y00 = (EY[i00] >> 1) - 512;
      const int32_t x10 = (EX[i10] >> 1) - 512, y10 = (EY[i10] >> 1) - 512;
      const int32_t x01 = (EX[i01] >> 1) - 512, y01 = (EY[i01] >> 1) - 512;
      const int32_t x11 = (EX[i11] >> 1) - 512, y11 = (EY[i11] >> 1) - 512;
      const int32_t minx = imin(imin(x00, x10), imin(x01, x11));
      const int32_t maxx = imax(imax(x00, x10), imax(x01, x11));
      const int32_t miny = imin(imin(y00, y10), imin(y01, y11));
      const int32_t maxy = imax(imax(y00, y10), imax(y01, y11));
      if (maxx < -ONE || minx >= TW * ONE || maxy < -ONE || miny >= TH * ONE) continue;
      const int32_t lu = imax(oct(x10 - x00, y10 - y00), oct(x11 - x01, y11 - y01));
      const int32_t lv = imax(oct(x01 - x00, y01 - y00), oct(x11 - x10, y11 - y10));
      const int32_t nu = clampi(((lu + 1535) * 683) >> 20, 1, 8);
      const int32_t nv = clampi(((lv + 1535) * 683) >> 20, 1, 8);
      const int32_t inv = INV[nu * nv];
      const int32_t er = ((((CR[i00 * 3] + CR[i10 * 3] + CR[i01 * 3] + CR[i11 * 3]) * qa) >> 7) * inv) >> 12;
      const int32_t eg = ((((CR[i00 * 3 + 1] + CR[i10 * 3 + 1] + CR[i01 * 3 + 1] + CR[i11 * 3 + 1]) * qa) >> 7) * inv) >> 12;
      const int32_t eb = ((((CR[i00 * 3 + 2] + CR[i10 * 3 + 2] + CR[i01 * 3 + 2] + CR[i11 * 3 + 2]) * qa) >> 7) * inv) >> 12;
      if (er + eg + eb == 0) continue;
      // a cell wholly inside needs no test at each point
      const bool inside = minx >= 0 && miny >= 0 && maxx < (TW - 1) * ONE && maxy < (TH - 1) * ONE;
      const int32_t iy0 = clampi(miny >> 10, 0, TH - 1);
      const int32_t iy1 = clampi((maxy >> 10) + 1, 0, TH - 1);
      const int32_t ix0 = clampi(minx >> 10, 0, TW - 1);
      const int32_t ix1 = clampi((maxx >> 10) + 1, 0, TW - 1);
      for (int32_t y = iy0; y <= iy1; y++) {
        if (ix0 < LX0[y]) LX0[y] = ix0;
        if (ix1 > LX1[y]) LX1[y] = ix1;
      }
      for (int32_t j = 0; j < nv; j++) {
        const int32_t fv = FR[nv * 9 + j];
        const int32_t lx = x00 + (((x01 - x00) * fv) >> 12);
        const int32_t ly = y00 + (((y01 - y00) * fv) >> 12);
        const int32_t rx = x10 + (((x11 - x10) * fv) >> 12);
        const int32_t ry = y10 + (((y11 - y10) * fv) >> 12);
        for (int32_t i = 0; i < nu; i++) {
          const int32_t fu = FR[nu * 9 + i];
          const int32_t sx = lx + (((rx - lx) * fu) >> 12);
          const int32_t sy = ly + (((ry - ly) * fu) >> 12);
          const int32_t ix = sx >> 10;
          const int32_t iy = sy >> 10;
          if (!inside && (ix < -1 || iy < -1 || ix >= TW || iy >= TH)) continue;
          const int32_t wx = (sx & 1023) >> 2;
          const int32_t wy = (sy & 1023) >> 2;
          // each channel split between the two rows, then each row between the two columns
          const int32_t rb = (er * wy) >> 8, gb = (eg * wy) >> 8, bb = (eb * wy) >> 8;
          const int32_t rt = er - rb, gt = eg - gb, bt = eb - bb;
          const int32_t rtr = (rt * wx) >> 8, gtr = (gt * wx) >> 8, btr = (bt * wx) >> 8;
          const int32_t rbr = (rb * wx) >> 8, gbr = (gb * wx) >> 8, bbr = (bb * wx) >> 8;
          uint32_t* p = ACC + (iy * TW + ix) * 3;
          if (inside) {
            p[0] += (uint32_t)(rt - rtr);
            p[1] += (uint32_t)(gt - gtr);
            p[2] += (uint32_t)(bt - btr);
            p[3] += (uint32_t)rtr;
            p[4] += (uint32_t)gtr;
            p[5] += (uint32_t)btr;
            uint32_t* q = p + TW * 3;
            q[0] += (uint32_t)(rb - rbr);
            q[1] += (uint32_t)(gb - gbr);
            q[2] += (uint32_t)(bb - bbr);
            q[3] += (uint32_t)rbr;
            q[4] += (uint32_t)gbr;
            q[5] += (uint32_t)bbr;
            continue;
          }
          if (iy >= 0) {
            if (ix >= 0) {
              p[0] += (uint32_t)(rt - rtr);
              p[1] += (uint32_t)(gt - gtr);
              p[2] += (uint32_t)(bt - btr);
            }
            if (ix + 1 < TW) {
              p[3] += (uint32_t)rtr;
              p[4] += (uint32_t)gtr;
              p[5] += (uint32_t)btr;
            }
          }
          if (iy + 1 < TH) {
            uint32_t* q = p + TW * 3;
            if (ix >= 0) {
              q[0] += (uint32_t)(rb - rbr);
              q[1] += (uint32_t)(gb - gbr);
              q[2] += (uint32_t)(bb - bbr);
            }
            if (ix + 1 < TW) {
              q[3] += (uint32_t)rbr;
              q[4] += (uint32_t)gbr;
              q[5] += (uint32_t)bbr;
            }
          }
        }
      }
    }
  }
}

// a colour, sixteen times the light, through the tone, into out
static inline void tone3(int32_t r, int32_t g, int32_t b, int32_t* out) {
  const int32_t m = r > g ? (r > b ? r : b) : g > b ? g : b;
  if (m < 1024) {
    out[0] = out[1] = out[2] = 0;
    return;
  }
  const int32_t k = m < 4193280 ? TK[m >> 10] : (255 << 22) / m;
  out[0] = (r * k) >> 22;
  out[1] = (g * k) >> 22;
  out[2] = (b * k) >> 22;
}

// the half-size rows round LED row y, blended a quarter and three quarters, into out; SPAN holds
// the LED columns either was touched in, and false says both rows are dark
static bool blendRow(int32_t y, int32_t* out) {
  const int32_t ya = (y & 1) == 1 ? y >> 1 : (y >> 1) - 1;
  const int32_t wa = (y & 1) == 1 ? 3 : 1;
  const bool okA = ya >= 0 && LX1[ya] >= 0;
  const bool okB = ya + 1 < TH && LX1[ya + 1] >= 0;
  if (!okA && !okB) return false;
  const int32_t c0 = okA ? (okB ? imin(LX0[ya], LX0[ya + 1]) : LX0[ya]) : LX0[ya + 1];
  const int32_t c1 = okA ? (okB ? imax(LX1[ya], LX1[ya + 1]) : LX1[ya]) : LX1[ya + 1];
  const uint32_t* pa = ACC + ya * TW * 3;
  const uint32_t* pb = pa + TW * 3;
  const int32_t wb = 4 - wa;
  if (okA && okB)
    for (int32_t i = c0 * 3; i < c1 * 3 + 3; i++) out[i] = (int32_t)pa[i] * wa + (int32_t)pb[i] * wb;
  else if (okA)
    for (int32_t i = c0 * 3; i < c1 * 3 + 3; i++) out[i] = (int32_t)pa[i] * wa;
  else
    for (int32_t i = c0 * 3; i < c1 * 3 + 3; i++) out[i] = (int32_t)pb[i] * wb;
  // the rest of the row is dark: the floor and her head read past the span
  memset(out, 0, c0 * 3 * sizeof(int32_t));
  memset(out + c1 * 3 + 3, 0, (TW - 1 - c1) * 3 * sizeof(int32_t));
  SPAN[0] = c0 * 2 - 1;
  SPAN[1] = c1 * 2 + 2;
  return true;
}

void setup() {
  {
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
  for (int32_t r = 0; r < NR; r++) {
    LC[r] = ((R0 + r * DR) * 6434) / (ONE * NA);
    KC[r] = r > 0 ? (int32_t)(4294967296LL / ((int64_t)LC[r] * LC[r])) : 0;
    QA[r] = ((R0 + r * DR + (DR >> 1)) * 256) / (R0 + (NR - 1) * DR);
  }
  KR = (int32_t)(4294967296LL / ((int64_t)DR * DR));
  for (int32_t a = 0; a < NA; a++) SPOKE[a] = (int16_t)((a * 4096) / NA);
  {
    const int32_t D2 = 1764;  // falls to half at 42 LEDs
    for (int32_t i = 0; i < NT; i++) {
      const int32_t d2 = i * 16 + 8;
      const int32_t fl = (4096 * D2) / (D2 + d2);
      FL[i] = (int16_t)fl;
      FD4[i] = (int16_t)(((fl * 4096) / isqrt(d2 * 256)) >> 4);
    }
  }
  {
    // tone: 255 (1 - e^(-i/104)), built by repeated multiplication in integers
    int32_t e = 1048576;
    for (int32_t i = 0; i < 4096; i++) {
      const int32_t tone = (255 * (1048576 - e) + 524288) / 1048576;
      TK[i] = (int16_t)(i == 0 ? 0 : (int32_t)(((int64_t)tone * 4194304) / (i * 1024 + 1023)));
      e -= e / 104;
    }
  }
  INV[0] = 0;
  for (int32_t n = 1; n < 80; n++) INV[n] = 65536 / n;
  for (int32_t n = 0; n < 81; n++) FR[n] = 0;
  for (int32_t n = 1; n <= 8; n++)
    for (int32_t j = 0; j < n; j++) FR[n * 9 + j] = ((2 * j + 1) << 11) / n;
  if (!ACC) ACC = (uint32_t*)PFMem::alloc(TW * TH * 3 * sizeof(uint32_t));
  if (!MESH) MESH = (int32_t*)PFMem::alloc(N * 15 * sizeof(int32_t));
  if (MESH) {
    X_ = MESH;
    Y_ = MESH + N;
    Z_ = MESH + N * 2;
    PX = MESH + N * 3;
    PY = MESH + N * 4;
    PZ = MESH + N * 5;
    NX_ = MESH + N * 6;
    NY_ = MESH + N * 7;
    NZ_ = MESH + N * 8;
    EX = MESH + N * 9;
    EY = MESH + N * 10;
    EZ = MESH + N * 11;
    CR = MESH + N * 12;
  }
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &figureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wandsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &drapeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampsK, -1.0f, 1.0f, 2.0f / 48.0f);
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
  memset(ACC, 0, TW * TH * 3 * sizeof(uint32_t));
  for (int32_t y = 0; y < TH; y++) {
    LX0[y] = TW;
    LX1[y] = -1;
  }
  lamps();
  lightKnots();
  head();
  layCells();
  const int32_t cx = (32 * ONE + trav) >> 10;
  const int32_t hy0 = ((ny - 5 * ONE) >> 10) - 5;
  const int32_t hx0 = cx - 4;
  const int32_t ly = LP[1] + (wash >> 10);
  for (int32_t y = 0; y < H; y++) {
    const bool floor = y >= FY;
    const bool lit = blendRow(y, RB);
    int32_t x0 = lit ? SPAN[0] : W;
    int32_t x1 = lit ? SPAN[1] : -1;
    // the floor is glossy: it gives back what stands above it, fainter row by row
    const int32_t fade = floor ? 104 - (y - FY) * 11 : 0;  // of 256
    // the cloth behind her, washed by the side lamps most at their own height, and on the floor its reflection
    const int32_t yb = floor ? 2 * FY - 1 - y : y;
    const int32_t dl = yb < ly ? ly - yb : yb - ly;
    const int32_t bw0 = 40 + imax(0, 216 - ((dl * 216) >> 6));  // of 256
    const int32_t bw = floor ? (bw0 * fade) >> 8 : bw0;
    const int32_t blr = (LCOL[3] * bw * 20) >> 4;
    const int32_t blg = (LCOL[4] * bw * 20) >> 4;
    const int32_t blb = (LCOL[5] * bw * 20) >> 4;
    const int32_t dbr = ((LCOL[6] * bw * 20) >> 4) - blr;
    const int32_t dbg = ((LCOL[7] * bw * 20) >> 4) - blg;
    const int32_t dbb = ((LCOL[8] * bw * 20) >> 4) - blb;
    // where neither silk nor her head is, the cloth behind her alone, blended between its two ends
    if (!floor) {
      tone3(blr, blg, blb, TB);
      tone3(blr + ((dbr * 63) >> 6), blg + ((dbg * 63) >> 6), blb + ((dbb * 63) >> 6), TB + 3);
    }
    const bool mirror = floor && blendRow(2 * FY - 1 - y, RM);
    const bool inHead = y >= hy0 && y < hy0 + 11;
    if (floor) {
      x0 = 0;
      x1 = W - 1;
    }
    if (inHead) {
      x0 = imin(x0, hx0);
      x1 = imax(x1, hx0 + 8);
    }
    x0 = imax(0, x0);
    x1 = imin(W - 1, x1);
    if (!floor && (TB[0] | TB[1] | TB[2] | TB[3] | TB[4] | TB[5]) != 0) {
      // (x * 65) >> 6 is x itself below 64, so the blend is carried along the row by sums
      const int32_t er = TB[3] - TB[0], eg = TB[4] - TB[1], eb = TB[5] - TB[2];
      int32_t ar = 0, ag = 0, ab = 0;
      for (int32_t x = 0; x < W; x++, ar += er, ag += eg, ab += eb) {
        if (x == x0) {
          x = x1;
          ar = er * x;
          ag = eg * x;
          ab = eb * x;
          continue;
        }
        PFCanvas::setPixel(x, y, (uint8_t)(TB[0] + (ar >> 6)), (uint8_t)(TB[1] + (ag >> 6)), (uint8_t)(TB[2] + (ab >> 6)));
      }
    }
    if (!floor && !inHead) {
      // a row of silk alone: the cloth behind her carried along the row by sums, and the two
      // half-size cells either side of each LED, three to one, the dark cells at the ends reading 0
      int32_t ar = dbr * x0, ag = dbg * x0, ab = dbb * x0;
      for (int32_t x = x0; x <= x1; x++, ar += dbr, ag += dbg, ab += dbb) {
        const int32_t* q = RB + ((x - 1) >> 1) * 3;
        int32_t r = blr + (ar >> 6);
        int32_t g = blg + (ag >> 6);
        int32_t b = blb + (ab >> 6);
        if ((x & 1) == 1) {
          r += q[0] * 3 + q[3];
          g += q[1] * 3 + q[4];
          b += q[2] * 3 + q[5];
        } else {
          r += q[0] + q[3] * 3;
          g += q[1] + q[4] * 3;
          b += q[2] + q[5] * 3;
        }
        const int32_t m = r > g ? (r > b ? r : b) : g > b ? g : b;
        if (m < 1024) continue;
        const int32_t k = m < 4193280 ? TK[m >> 10] : (255 << 22) / m;
        PFCanvas::setPixel(x, y, (uint8_t)((r * k) >> 22), (uint8_t)((g * k) >> 22), (uint8_t)((b * k) >> 22));
      }
      continue;
    }
    for (int32_t x = x0; x <= x1; x++) {
      // sixteen times the light, from the half-size cells a quarter and three quarters either side
      const int32_t xa = (x & 1) == 1 ? x >> 1 : (x >> 1) - 1;
      const int32_t wa = (x & 1) == 1 ? 3 : 1;
      int32_t r = blr + ((dbr * x) >> 6);
      int32_t g = blg + ((dbg * x) >> 6);
      int32_t b = blb + ((dbb * x) >> 6);
      if (lit) {
        if (xa >= 0) {
          r += RB[xa * 3] * wa;
          g += RB[xa * 3 + 1] * wa;
          b += RB[xa * 3 + 2] * wa;
        }
        if (xa + 1 < TW) {
          r += RB[xa * 3 + 3] * (4 - wa);
          g += RB[xa * 3 + 4] * (4 - wa);
          b += RB[xa * 3 + 5] * (4 - wa);
        }
      }
      if (mirror) {
        int32_t mr = 0, mg = 0, mb = 0;
        if (xa >= 0) {
          mr = RM[xa * 3] * wa;
          mg = RM[xa * 3 + 1] * wa;
          mb = RM[xa * 3 + 2] * wa;
        }
        if (xa + 1 < TW) {
          mr += RM[xa * 3 + 3] * (4 - wa);
          mg += RM[xa * 3 + 4] * (4 - wa);
          mb += RM[xa * 3 + 5] * (4 - wa);
        }
        r += (mr >> 8) * fade;
        g += (mg >> 8) * fade;
        b += (mb >> 8) * fade;
      }
      if (floor) {
        const int32_t dx = x - cx;
        // where each lamp falls on the floor: the front one under her, the side ones at the wings
        const int32_t pool = imax(0, 40 - (dx < 0 ? -dx : dx)) * (H - y + 4);
        const int32_t pl = imax(0, 30 - x) * (H - y + 4);
        const int32_t pr = imax(0, x - 33) * (H - y + 4);
        r += (LCOL[0] * pool + LCOL[3] * pl + LCOL[6] * pr) >> 1;
        g += (LCOL[1] * pool + LCOL[4] * pl + LCOL[7] * pr) >> 1;
        b += (LCOL[2] * pool + LCOL[5] * pl + LCOL[8] * pr) >> 1;
      }
      if (inHead && x >= hx0 && x < hx0 + 9) {
        const int32_t p = ((y - hy0) * 9 + x - hx0) * 3;
        r += HEAD[p];
        g += HEAD[p + 1];
        b += HEAD[p + 2];
      }
      const int32_t m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m < 1024) continue;  // setFrame() cleared the canvas (a 64 by 128 frame is a rotated one)
      const int32_t k = m < 4193280 ? TK[m >> 10] : (255 << 22) / m;
      PFCanvas::setPixel(x, y, (uint8_t)((r * k) >> 22), (uint8_t)((g * k) >> 22), (uint8_t)((b * k) >> 22));
    }
  }
  PFCanvas::present();
}

}  // namespace Serpentine
