// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Phugoid
// Author:  patternflow-lab
// Lineage: the phugoid, the long oscillation of a glider's speed and height (Frederick Lanchester, 1908, year from memory), in his reduced equations dv/dt = -sin(theta) - c v^2, dtheta/dt = (v^2 - cos(theta)) / v; the stall branch, the lanes and the drawing original, pattern round 345
// Twin:    incoming/pattern-study/patterns/phugoid.js (the JavaScript is the source of truth)
//
// The device's copy of Phugoid, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic. A plane is stepped
// 120 times a second as speed, heading and the lift left, in Q16 with the
// heading in 2^32 steps a turn: two reads of a 1024-step sine with one
// interpolation, one 64-bit division and about twenty multiplies a step, so a
// frame at 60 fps is two steps for each of up to seven planes. A throw flies
// 9 s of the model at once on a coarse step to fit the plane to its lane, 360
// steps once every 13 to 21 s a lane. The lanes are started one to an update,
// each flown 60 to 700 steps into its flight, so no frame at the start or at
// a change of Fleet is long. A frame is built in two 8 KB planes from PFMem,
// a coverage and a colour index: each lane's ribbon keeps up to 128 points,
// each set down as a 6 by 6 sprite (36 LEDs) and every third one also as an
// 8 by 8 halo (64 LEDs), the sprites cut in setup() for the 8 by 8 places a
// point can sit within an LED, then the darts (81 LEDs each), then one pass
// over the panel mixes sky, cloud and ribbon and writes each LED once.
// setup() also builds the sine, the ribbon palette, the sky, a 128 by 32
// strip of cloud and the fade table; nothing calls libm after it, nothing is
// allocated, and the statics come to about 23 KB. The clocks count 8333 us
// steps and every random draw is one 32-bit word.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Phugoid {
const char* NAME = "Phugoid";
const char* const KNOB_LABELS[4] = {"Launch", "Drag", "Trim", "Fleet"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int MAXL = 7;
constexpr int NT = 128;
constexpr int LS = 32;
constexpr int32_t STEP_US = 8333;
constexpr int32_t H16 = 643;
constexpr int32_t KA = 6706733;
constexpr int RLIFE = 840;

enum {
  F_MODE = 0, F_V = 1, F_TH = 2, F_PH = 3, F_SL = 4, F_STL = 5, F_XW = 6, F_YW = 7, F_VX = 8, F_VY = 9, F_CAM = 10,
  F_KU = 11, F_AGE = 12, F_CAP = 13, F_FADE = 14, F_REST = 15, F_RET = 16, F_END = 17, F_LX = 18, F_LY = 19, F_LT = 20, F_LNCH = 21
};

constexpr int32_t VFL = 6554, VIN = 19661, VOUT = 47186, VMAX = 235930;
constexpr int32_t WS16 = 196608, CS16 = 65536, BIAS14 = 1966, TUM16 = 524288;
constexpr int32_t KF = 3858;
constexpr int32_t X0 = 44 * 65536;
constexpr int32_t KC = 246;
constexpr int32_t FLOOR_Y = 117965;
constexpr int32_t SIDE = 4 * 65536;

// knobs, opening where the Lab opens them
float launch = 0.0f;
float drag = 2.0f;
float trim = 0.0f;
float fleet = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint8_t WT[252];       // the ribbon's bell, by squared distance over 8
uint8_t HT[106];       // its halo, by squared distance over 32
uint8_t SC[64 * 36];   // the bell as sprites, 6 by 6, for the 8 by 8 places a point can sit within an LED
uint8_t SH[64 * 64];   // the halo the same way, 8 by 8
uint8_t FADE[105];     // what is left of a ribbon at an age over 8 steps
uint8_t PAL[64 * 3];   // 12 speeds x 4 stall levels, then the dart in white and in rose
uint8_t GRAD[H * 3];   // the dusk sky, row by row
uint8_t CLOUD[128 * 32];
const uint8_t GLOW[10] = {90, 34, 26, 20, 15, 11, 8, 5, 3, 1};

struct State {
  bool ready;
  int n, booted;
  int32_t tick, acc;
  int32_t lam, c16, lq, dq, tq;
};
State st;
int32_t ln[(MAXL + 1) * LS];
int32_t tx[MAXL * NT];
int16_t ty[MAXL * NT];
uint8_t tc[MAXL * NT];
uint16_t tb[MAXL * NT];
int32_t hd[MAXL], cn[MAXL], r0[MAXL], r1[MAXL];
uint8_t rl[H];
uint8_t bg[H * 3];
uint8_t* cov = nullptr;  // coverage of each LED, 64 by 128, from PFMem
uint8_t* col = nullptr;  // palette entry of each LED, from PFMem

static inline int32_t mulsh(int32_t a, int32_t b, int n) { return (int32_t)(((int64_t)a * (int64_t)b) >> n); }
static inline int32_t mulr(int32_t a, int32_t b, int n) { return (int32_t)(((int64_t)a * (int64_t)b + ((int64_t)1 << (n - 1))) >> n); }
static inline int32_t wrapadd(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }

static inline int sinq(int32_t a) {
  const uint32_t u = (uint32_t)a;
  const int i = (int)(u >> 22), f = (int)((u >> 12) & 1023u);
  const int s0 = SIN[i];
  return s0 + (((SIN[(i + 1) & 1023] - s0) * f) >> 10);
}
static inline int cosq(int32_t a) { return sinq(wrapadd(a, 1073741824)); }

inline uint32_t rnd32() { return esp_random(); }

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 252; i++) WT[i] = (uint8_t)(((2007 - 8 * i) * (2007 - 8 * i) * 240) / 4028049);
  for (int i = 0; i < 106; i++) HT[i] = (uint8_t)(((3364 - 32 * i) * (3364 - 32 * i) * 84) / 11316496);
  for (int q = 0; q < 64; q++) {
    const int qx = q & 7, qy = q >> 3;
    for (int ky = 0; ky < 6; ky++)
      for (int kx = 0; kx < 6; kx++) {
        const int dx = 16 * kx + 8 - (46 + 2 * qx), dy = 16 * ky + 8 - (46 + 2 * qy), d2 = dx * dx + dy * dy;
        SC[q * 36 + ky * 6 + kx] = d2 >= 2007 ? 0 : WT[d2 >> 3];
      }
    for (int ky = 0; ky < 8; ky++)
      for (int kx = 0; kx < 8; kx++) {
        const int dx = 16 * kx + 8 - (59 + 2 * qx), dy = 16 * ky + 8 - (59 + 2 * qy), d2 = dx * dx + dy * dy;
        SH[q * 64 + ky * 8 + kx] = d2 >= 3364 ? 0 : HT[d2 >> 5];
      }
  }
  for (int i = 0; i < 105; i++) {
    const int u = (i * 256) / 105;
    FADE[i] = (uint8_t)(255 - ((255 * u * u) >> 16));
  }
  {
    static const int SP[5][4] = {{0, 255, 246, 232}, {3, 255, 226, 168}, {5, 255, 186, 64}, {8, 255, 142, 36}, {11, 255, 104, 46}};
    static const int ROSE[3] = {255, 72, 140};
    for (int sc = 0; sc < 12; sc++) {
      int a = 0;
      while (a < 3 && SP[a + 1][0] <= sc) a++;
      const int t = ((sc - SP[a][0]) * 256) / (SP[a + 1][0] - SP[a][0]);
      for (int s = 0; s < 4; s++)
        for (int c = 0; c < 3; c++) {
          const int base = SP[a][c + 1] + (((SP[a + 1][c + 1] - SP[a][c + 1]) * t) >> 8);
          PAL[(sc * 4 + s) * 3 + c] = (uint8_t)(base + (((ROSE[c] - base) * (s * 85)) >> 8));
        }
    }
    static const int DW[3] = {255, 252, 240}, DR[3] = {255, 208, 224};
    for (int c = 0; c < 3; c++) {
      PAL[60 * 3 + c] = (uint8_t)DW[c];
      PAL[61 * 3 + c] = (uint8_t)DR[c];
    }
  }
  {
    static const int S[4][4] = {{0, 12, 8, 44}, {50, 46, 18, 84}, {96, 100, 28, 98}, {127, 178, 60, 104}};
    for (int y = 0; y < H; y++) {
      int a = 0;
      while (a < 2 && S[a + 1][0] <= y) a++;
      const int t = ((y - S[a][0]) * 256) / (S[a + 1][0] - S[a][0]);
      for (int c = 0; c < 3; c++) GRAD[y * 3 + c] = (uint8_t)(S[a][c + 1] + (((S[a + 1][c + 1] - S[a][c + 1]) * t) >> 8));
    }
  }
  {
    uint32_t g = 0x2545f491u;
    for (int i = 0; i < 128 * 32; i++) CLOUD[i] = 0;
    for (int k = 0; k < 22; k++) {
      g = g * 1664525u + 1013904223u;
      const int cx = (int)(g >> 16) & 127;
      g = g * 1664525u + 1013904223u;
      const int cy = (int)(g >> 16) & 31;
      g = g * 1664525u + 1013904223u;
      const int rx = 9 + (int)(g >> 16) % 18;
      g = g * 1664525u + 1013904223u;
      const int ry = 1 + (int)(g >> 16) % 3;
      g = g * 1664525u + 1013904223u;
      const int amp = 110 + (int)(g >> 16) % 146;
      for (int dy = -ry; dy <= ry; dy++)
        for (int dx = -rx; dx <= rx; dx++) {
          const int tx2 = 256 - (dx * dx * 256) / (rx * rx), ty2 = 256 - (dy * dy * 256) / ((ry + 1) * (ry + 1));
          const int v = (((amp * tx2 * tx2) >> 16) * ty2 * ty2) >> 16;
          const int i = ((cy + dy) & 31) * 128 + ((cx + dx) & 127);
          if (v > CLOUD[i]) CLOUD[i] = (uint8_t)v;
        }
    }
  }
  if (!cov) cov = (uint8_t*)PFMem::alloc(W * H);
  if (!col) col = (uint8_t*)PFMem::alloc(W * H);
  st.ready = false;
  st.booted = 0;
  st.tick = 4000;
  st.acc = 0;
}

// The model, stepped m steps' worth at a time. Reads and writes v, theta, the lift left (sl, Q12) and the stall
// switch of the lane at base b, and leaves the speed along and across the path (Q16 units) in F_VX and F_VY.
static void phys(int b, int m) {
  const int32_t h = H16 * m, ka = KA * m;
  int32_t v = ln[b + F_V], th = ln[b + F_TH], sl = ln[b + F_SL], stl = ln[b + F_STL];
  if (!stl) {
    if (v < VIN) stl = 1;
  } else if (v > VOUT) {
    stl = 0;
  }
  sl = stl ? sl - 205 * m : sl + 137 * m;
  sl = sl < 0 ? 0 : sl > 4096 ? 4096 : sl;
  const int32_t cs0 = cosq(th);
  const int32_t vv = mulsh(v, v, 16);
  const int32_t lift = mulsh(mulsh(st.lam, vv, 16), sl, 12);
  int32_t rate = (int32_t)(((int64_t)(lift - cs0 * 4) * 65536) / v);
  rate -= mulsh(mulsh(WS16, 4096 - sl, 12), cs0 + BIAS14, 14);
  th = wrapadd(th, mulsh(rate, ka, 16));
  const int32_t sn = sinq(th), cs = cosq(th);
  const int32_t dv = -(sn * 4) - mulsh(st.c16 + mulsh(CS16, 4096 - sl, 12), vv, 16);
  v += mulr(dv, h, 16);
  v = v < VFL ? VFL : v > VMAX ? VMAX : v;
  ln[b + F_V] = v;
  ln[b + F_TH] = th;
  ln[b + F_SL] = sl;
  ln[b + F_STL] = stl;
  ln[b + F_VX] = mulsh(v, cs, 14);
  ln[b + F_VY] = mulsh(v, sn, 14);
}

// a new plane in lane l: speed and angle drawn, fitted to the lane by flying 9 s of the throw at once
static void throwPlane(int l) {
  const int b = l * LS, s = MAXL * LS;
  const int32_t ra = (int32_t)(rnd32() >> 16), rb = (int32_t)(rnd32() >> 16), rc = (int32_t)(rnd32() >> 16), rd = (int32_t)(rnd32() >> 16);
  const int32_t lq = st.lq;
  const int32_t v0c = lq < 4096 ? 108134 - (((4096 - lq) * 95027) >> 12) : 108134 + (((lq - 4096) * 49152) >> 12);
  const int32_t v0 = mulsh(v0c, 47186 + ((ra * 36700) >> 16), 16);
  const int32_t th0 = -59652323 + rb * 5097;
  ln[s + F_V] = v0;
  ln[s + F_TH] = th0;
  ln[s + F_SL] = 4096;
  ln[s + F_STL] = 0;
  int32_t y = 0, ymax = 0, ymin = 0;
  for (int i = 0; i < 360; i++) {
    phys(s, 3);
    y += mulsh(ln[s + F_VY], H16 * 3, 16);
    if (y > ymax) ymax = y;
    if (y < ymin) ymin = y;
  }
  const int32_t hl = r1[l] - r0[l] + 1;
  const int32_t un = 458752 + 56797 * (7 - st.n);
  const int32_t room = (hl - 5) * 65536;
  int32_t uf = un;
  const int32_t rise = mulsh(ymax, un, 16);
  if (rise > room) uf = (int32_t)(((int64_t)un * room) / rise);
  ln[b + F_MODE] = 1;
  ln[b + F_V] = v0;
  ln[b + F_TH] = th0;
  ln[b + F_PH] = th0;
  ln[b + F_SL] = 4096;
  ln[b + F_STL] = 0;
  ln[b + F_XW] = ln[b + F_CAM] - SIDE;
  const int32_t hi = hl * 65536 - 209715 - mulsh(ymax, uf, 16);
  int32_t lo = 196608 - mulsh(ymin, uf, 16);
  lo = lo > hi ? hi : lo;
  ln[b + F_YW] = lo + mulsh(hi - lo, 20000 + ((rd * 45535) >> 16), 16);
  ln[b + F_KU] = mulsh(uf, H16, 16);
  ln[b + F_AGE] = 0;
  ln[b + F_CAP] = 1560 + ((rc * 960) >> 16);
  ln[b + F_FADE] = 255;
  ln[b + F_RET] = 0;
  ln[b + F_END] = 0;
  ln[b + F_LX] = ln[b + F_XW];
  ln[b + F_LY] = ln[b + F_YW];
  ln[b + F_LT] = st.tick;
  ln[b + F_LNCH] = lq;
}

static void pushPoint(int l, int b) {
  const int i = l * NT + hd[l];
  const int32_t v = ln[b + F_V], sl = ln[b + F_SL];
  int sc = ((v - 19661) * 11) / 111411;
  sc = sc < 0 ? 0 : sc > 11 ? 11 : sc;
  const int stl = ((4096 - sl) * 3 + 2048) >> 12;
  tx[i] = ln[b + F_XW] >> 8;
  const int32_t y = ln[b + F_YW] >> 8;
  ty[i] = (int16_t)(y < 0 ? 0 : y > 20000 ? 20000 : y);
  tc[i] = (uint8_t)(sc * 4 + stl);
  tb[i] = (uint16_t)(st.tick & 0xffff);
  hd[l] = (hd[l] + 1) & (NT - 1);
  if (cn[l] < NT) cn[l]++;
}

static void stepLane(int l) {
  const int b = l * LS, m = ln[b + F_MODE];
  if (ln[b + F_CAM] >= 1073741824) {
    // the world's x is a 32-bit number: every 77 minutes or so it is moved back by 2^30 with all that stands in it
    ln[b + F_CAM] -= 1073741824;
    ln[b + F_XW] -= 1073741824;
    ln[b + F_LX] -= 1073741824;
    for (int i = l * NT; i < l * NT + NT; i++) tx[i] -= 4194304;
  }
  if (m == 0) {
    ln[b + F_CAM] += ln[b + F_KU];
    if (--ln[b + F_REST] <= 0) throwPlane(l);
    return;
  }
  if (m == 2) {
    ln[b + F_CAM] += ln[b + F_KU];
    ln[b + F_FADE] -= 4;
    if (ln[b + F_FADE] <= 0) {
      ln[b + F_MODE] = 0;
      ln[b + F_REST] = 30 + (((int32_t)(rnd32() >> 16) * 150) >> 16);
    }
    return;
  }
  phys(b, 1);
  const int32_t sl = ln[b + F_SL], ku = ln[b + F_KU];
  // the dart's nose follows the heading, and spins while the lift is gone
  const int32_t diff = (int32_t)((uint32_t)ln[b + F_TH] - (uint32_t)ln[b + F_PH]);
  ln[b + F_PH] = wrapadd(wrapadd(ln[b + F_PH], mulsh(mulsh(diff, KF, 16), sl, 12)), -mulsh(mulsh(TUM16, 4096 - sl, 12), KA, 16));
  ln[b + F_XW] += mulsh(ln[b + F_VX], ku, 16);
  ln[b + F_YW] += mulsh(ln[b + F_VY], ku, 16);
  // the camera keeps pace with the glide and leans on the plane's place
  int32_t dc = ku + mulsh(ln[b + F_XW] - ln[b + F_CAM] - X0, KC, 16);
  dc = dc < 0 ? 0 : dc;
  ln[b + F_CAM] += dc;
  const int32_t dx = abs(ln[b + F_XW] - ln[b + F_LX]), dy = abs(ln[b + F_YW] - ln[b + F_LY]);
  if ((dx > dy ? dx + (dy >> 1) : dy + (dx >> 1)) >= 65536 || st.tick - ln[b + F_LT] >= 12) {
    pushPoint(l, b);
    ln[b + F_LX] = ln[b + F_XW];
    ln[b + F_LY] = ln[b + F_YW];
    ln[b + F_LT] = st.tick;
  }
  ln[b + F_AGE]++;
  if (ln[b + F_YW] <= FLOOR_Y) {
    ln[b + F_YW] = FLOOR_Y;
    ln[b + F_MODE] = 2;
    return;
  }
  if (ln[b + F_RET] > 0 && --ln[b + F_RET] == 0) ln[b + F_END] = 1;
  if (ln[b + F_AGE] >= ln[b + F_CAP] || ln[b + F_XW] - ln[b + F_CAM] < -10 * 65536) ln[b + F_END] = 1;
  if (ln[b + F_END]) {
    ln[b + F_FADE] -= 5;
    if (ln[b + F_FADE] <= 0) {
      ln[b + F_MODE] = 0;
      ln[b + F_REST] = 30 + (((int32_t)(rnd32() >> 16) * 150) >> 16);
    }
  }
}

// the lanes, the ground lines, and every plane already some way into its flight
static void layout(int n) {
  st.n = n;
  for (int l = 0; l < n; l++) {
    r0[l] = (l * H) / n;
    r1[l] = ((l + 1) * H) / n - 1;
  }
  for (int l = 0; l < n; l++)
    for (int y = r0[l]; y <= r1[l]; y++) rl[y] = (uint8_t)l;
  for (int i = 0; i < H * 3; i++) bg[i] = GRAD[i];
  for (int l = 0; l < n; l++)
    for (int d = 0; d < 10; d++) {
      const int row = r1[l] - d;
      if (row < r0[l]) break;
      static const int F[3] = {255, 150, 110};
      for (int c = 0; c < 3; c++) {
        const int p = row * 3 + c;
        bg[p] = (uint8_t)(bg[p] + (((F[c] - bg[p]) * GLOW[d]) >> 8));
      }
    }
  st.booted = 0;
  st.acc = 0;
  st.ready = true;
}

// one lane, thrown and flown some way (0.5 to 6.5 s) into its flight, a lane to each update so that no frame is long
static void bootLane(int l) {
  const int b = l * LS;
  const int32_t t0 = st.tick;
  for (int i = 0; i < LS; i++) ln[b + i] = 0;
  hd[l] = 0;
  cn[l] = 0;
  throwPlane(l);
  const int steps = 60 + (((int32_t)(rnd32() >> 16) * 640) >> 16);
  st.tick = t0 - steps;
  for (int k = 0; k < steps; k++) {
    st.tick++;
    stepLane(l);
  }
  st.tick = t0;
}

static inline int32_t clampi(int32_t x, int32_t lo, int32_t hi) { return x < lo ? lo : x > hi ? hi : x; }
static inline float clampf(float x, float lo, float hi) { return x < lo ? lo : x > hi ? hi : x; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &launch, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &drag, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &trim, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &fleet, -1.0f, 1.0f, 2.0f / 48.0f);

  st.lq = PFMath::ifloor((clampf(launch, -1.0f, 1.0f) + 1.0f) * 4096.0f + 0.5f);
  st.dq = PFMath::ifloor(clampf(drag, 0.0f, 4.0f) * 1024.0f + 0.5f);
  st.tq = PFMath::ifloor((clampf(trim, -1.0f, 1.0f) + 1.0f) * 4096.0f + 0.5f);
  const int n = 4 + PFMath::ifloor((clampf(fleet, -1.0f, 1.0f) + 1.0f) * 1.5f + 0.5f);
  st.c16 = ((st.dq * st.dq * 9) >> 13) + ((st.dq * 524) >> 10);
  st.lam = st.tq >= 4096 ? 65536 + (((st.tq - 4096) * 24904) >> 12) : 65536 - (((4096 - st.tq) * 18350) >> 12);
  if (!st.ready || n != st.n) layout(n);
  if (st.booted < st.n) bootLane(st.booted++);
  // a Launch that has moved takes the planes in flight out, one lane after another
  for (int l = 0; l < st.booted; l++) {
    const int b = l * LS;
    if (ln[b + F_MODE] == 1 && !ln[b + F_END] && ln[b + F_RET] == 0 && abs(ln[b + F_LNCH] - st.lq) > 600) ln[b + F_RET] = 36 + 30 * l;
  }
  st.acc += (int32_t)(dt * 1000000.0f + 0.5f);
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    st.tick++;
    for (int l = 0; l < st.booted; l++) stepLane(l);
  }
}

// a dart at (sx, sy) in Q4 LEDs, pointing along heading ph, into lane rows lr0..lr1
static void drawDart(int sx, int sy, int32_t ph, int lr0, int lr1, int alpha, int idx) {
  const int c = cosq(ph), s = sinq(ph);
  const int px0 = (sx >> 4) - 4, py0 = (sy >> 4) - 4;
  for (int py = py0; py <= py0 + 8; py++) {
    if (py < lr0 || py > lr1) continue;
    for (int px = px0; px <= px0 + 8; px++) {
      if (px < 0 || px >= W) continue;
      const int wx = px * 16 + 8 - sx, wy = sy - (py * 16 + 8);
      const int u = (wx * c + wy * s) >> 14, w = (-wx * s + wy * c) >> 14;
      const int aw = w < 0 ? -w : w;
      // eight times the distance inside the front edges and the back edge, in Q4 LEDs
      int mg = 3 * (48 - u) - 8 * aw;
      const int m2 = 8 * (u + 40);
      if (m2 < mg) mg = m2;
      int cv = 128 + 2 * mg;
      cv = cv < 0 ? 0 : cv > 255 ? 255 : cv;
      cv = (cv * alpha) >> 8;
      const int p = py * W + px;
      if (cv >= cov[p] && cv > 0) {
        cov[p] = (uint8_t)cv;
        col[p] = (uint8_t)idx;
      }
    }
  }
}

// a sprite of n by n LEDs set down with its corner at (x, y) in Q4, kept inside the lane rows lr0..lr1
static void splat(const uint8_t* sp, int n, int x, int y, int al, int idx, int lr0, int lr1) {
  const int px0 = x >> 4, py0 = y >> 4;
  const int kx0 = px0 < 0 ? -px0 : 0, kx1 = px0 > W - n ? W - px0 : n;
  const int ky0 = py0 < lr0 ? lr0 - py0 : 0, ky1 = py0 + n > lr1 + 1 ? lr1 + 1 - py0 : n;
  const int base = ((((y & 15) >> 1) << 3) | ((x & 15) >> 1)) * n * n;
  for (int ky = ky0; ky < ky1; ky++) {
    uint8_t* cr = cov + (py0 + ky) * W + px0;
    uint8_t* kr = col + (py0 + ky) * W + px0;
    const uint8_t* s0 = sp + base + ky * n;
    for (int kx = kx0; kx < kx1; kx++) {
      const int v = (s0[kx] * al) >> 8;
      if (v > cr[kx]) {
        cr[kx] = (uint8_t)v;
        kr[kx] = (uint8_t)idx;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!st.ready) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < W * H; i++) cov[i] = 0;
  const int32_t tick = st.tick;
  for (int pass = 0; pass < 2; pass++)
    for (int l = 0; l < st.booted; l++) {
      const int b = l * LS, lr0 = r0[l], lr1 = r1[l], cam = ln[b + F_CAM] >> 8;
      int i = hd[l];
      for (int k = 0; k < cn[l]; k++) {
        i = (i - 1) & (NT - 1);
        const int j = l * NT + i;
        const int age = (tick - tb[j]) & 0xffff;
        if (age >= RLIFE) break;
        const int sx = (tx[j] - cam) >> 4;
        if (sx < -48 || sx > (W + 3) * 16) continue;
        const int sy = (lr1 + 1) * 16 - (ty[j] >> 4);
        int al = FADE[age >> 3];
        if (age < 24) al = (al * age) / 24;
        const int idx = tc[j];
        if (pass == 0) {
          if (k % 3) continue;
          splat(SH, 8, sx - 58, sy - 58, al, idx, lr0, lr1);
          continue;
        }
        splat(SC, 6, sx - 45, sy - 45, al, idx, lr0, lr1);
      }
    }
  for (int l = 0; l < st.booted; l++) {
    const int b = l * LS, md = ln[b + F_MODE];
    if (md == 0) continue;
    const int sx = (ln[b + F_XW] - ln[b + F_CAM]) >> 12;
    if (sx < -80 || sx > (W + 5) * 16) continue;
    const int sy = (r1[l] + 1) * 16 - (ln[b + F_YW] >> 12);
    const bool tumble = 4096 - ln[b + F_SL] > 1500;
    drawDart(sx, sy, md == 2 ? ln[b + F_TH] : ln[b + F_PH], r0[l], r1[l], ln[b + F_FADE], tumble ? 61 : 60);
  }
  for (int y = 0; y < H; y++) {
    const int l = rl[y], off = ln[l * LS + F_CAM] >> 18, crow = ((y - r0[l] + 5 * l) & 31) * 128;
    const int ar = bg[y * 3], ag = bg[y * 3 + 1], ab = bg[y * 3 + 2];
    for (int x = 0; x < W; x++) {
      const int p = y * W + x, c = cov[p], cl = (CLOUD[crow + ((x + off) & 127)] * 56) >> 8;
      if (c == 0 && cl == 0) {
        PFCanvas::setPixel(x, y, (uint8_t)ar, (uint8_t)ag, (uint8_t)ab);
        continue;
      }
      // the sky here, with a streak of cloud over it
      const int br = ar + (((255 - ar) * cl) >> 8), bgc = ag + (((170 - ag) * cl) >> 8), bb = ab + (((200 - ab) * cl) >> 8);
      if (c == 0) {
        PFCanvas::setPixel(x, y, (uint8_t)br, (uint8_t)bgc, (uint8_t)bb);
      } else {
        const int k = col[p] * 3, c2 = c + (c >> 7);
        PFCanvas::setPixel(x, y, (uint8_t)(br + (((PAL[k] - br) * c2) >> 8)), (uint8_t)(bgc + (((PAL[k + 1] - bgc) * c2) >> 8)),
                           (uint8_t)(bb + (((PAL[k + 2] - bb) * c2) >> 8)));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Phugoid
