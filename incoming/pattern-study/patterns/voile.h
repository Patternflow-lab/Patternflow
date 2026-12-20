// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Voile
// Author:  patternflow-lab
// Lineage: a woven mesh as a two-dimensional diffraction grating, its orders on the weave's reciprocal lattice at angles that grow with the wavelength; original, pattern round 635
// Twin:    incoming/pattern-study/patterns/voile.js (the JavaScript is the source of truth)
// Round:   635
//
// The device's copy of Voile, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the spot
// kernels, the cloth's glow kernel, the tone curve and the fold shading, and
// takes about 63 KB from the heap in one piece: the frame's light summed per
// channel, the fold shading every fourth row and the glow's grid of nodes.
// The first update() runs 1800 ticks before the panel opens. A tick moves the
// signal, the windows, the cars, the three folds, the sway and the draught. A
// frame gathers up to 72 lights and adds each one's glow to the grid. The
// orders' weights are worked out once a frame and kept brightest first, and
// each light walks them until its spots fall under the floor. A spot is a
// small kernel. A lamp with an unbroken spectrum lays a dash of them from its
// first line to its last, never more than one LED apart. Above Weave's middle
// each light wears a ring of points, and a faint light one ring of beads two
// LEDs apart. The cloth is worked out once every two rows and its glow once
// every two LEDs, then the light is added and toned LED by LED. The PC's
// estimate for the board is 6.9 ms at the opening and 11.6 ms with every knob
// at the top, the heaviest of the eleven settings. No libm call runs after
// setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Voile {
const char* NAME = "Voile";
const char* const KNOB_LABELS[4] = {"Weave", "Lamps", "Drape", "Pitch"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 1800;    // ticks run before the panel opens
constexpr int32_t NO = 3;        // orders each way

// spectral lines: wavelength over 550 nm (Q8), colour, weight (Q8); each spectrum a run of lines
constexpr int32_t NSP = 10;
static const int32_t SP0[NSP + 1] = {0, 3, 5, 7, 10, 12, 13, 14, 15, 18, 20};
constexpr int32_t NLN = 20;
static const int32_t LINES[NLN][5] = {
    // 0 a white LED street lamp: the blue die and the two halves of the yellow phosphor
    {210, 40, 70, 255, 150}, {258, 170, 255, 80, 200}, {286, 255, 140, 40, 170},
    // 1 high-pressure sodium
    {266, 255, 200, 50, 210}, {283, 255, 110, 20, 190},
    // 2 a warm room behind a blind
    {262, 255, 205, 110, 170}, {290, 255, 110, 40, 210},
    // 3 mercury vapour
    {203, 80, 70, 255, 150}, {254, 80, 255, 130, 230}, {269, 255, 225, 70, 150},
    // 4 neon
    {298, 255, 35, 20, 255}, {275, 255, 120, 20, 70},
    // 5 the signal's green
    {235, 20, 255, 140, 255},
    // 6 the signal's amber
    {273, 255, 165, 10, 255},
    // 7 red: the signal, the tail lamps, the mast light
    {292, 255, 25, 10, 255},
    // 8 a halogen headlamp
    {228, 160, 190, 255, 90}, {252, 255, 225, 150, 170}, {281, 255, 160, 80, 200},
    // 9 a television
    {215, 70, 110, 255, 200}, {250, 120, 220, 255, 120},
};
static int32_t LAM[NLN], LR[NLN], LG[NLN], LB[NLN], LWT[NLN];
// the spectra with no gaps between their lines: the LED's phosphor, sodium at high pressure, a lamp
// filament behind a blind, halogen
static const int32_t CONT[NSP] = {1, 1, 1, 0, 0, 0, 0, 0, 1, 0};
// 65536 over n, for the steps along a dash
static int32_t RCP[25];
static int32_t ZR[NSP], ZG[NSP], ZB[NSP], ML[NSP];

// fixed lights: x, y (LEDs), spectrum, brightness (Q8), the Lamps value it comes in at (Q8, -1 always), core
constexpr int32_t NFIX = 8;
static const int32_t FIX[NFIX][6] = {
    {24, 70, 0, 256, -1, 2},   // the street lamp under the window
    {50, 82, 1, 220, 40, 1},   // sodium on the far kerb
    {38, 99, 5, 190, 120, 1},  // the signal
    {13, 54, 4, 170, 300, 1},  // a neon sign
    {53, 9, 7, 170, 380, 1},   // the mast light on a tower
    {6, 87, 1, 150, 600, 1},   // a sodium lamp down the street
    {60, 63, 3, 170, 700, 1},  // a mercury lamp
    {31, 86, 1, 110, 820, 0},  // the next sodium lamp along
};
// windows: x, y, the Lamps value it comes in at
constexpr int32_t NWIN = 18;
static const int32_t WIN[NWIN][3] = {
    {6, 24, 330},  {12, 24, 540}, {18, 24, 760}, {6, 31, 640},  {12, 31, 260}, {18, 31, 880},
    {6, 38, 420},  {12, 38, 800}, {18, 38, 960}, {44, 29, 300}, {50, 29, 660}, {56, 29, 900},
    {44, 37, 380}, {50, 37, 470}, {56, 37, 990}, {44, 45, 840}, {50, 45, 230}, {56, 45, 940},
};

// lanes: y, direction, scale (Q8), the stop line's x (-1 none), the Lamps value it opens at
constexpr int32_t NLANE = 4, CPL = 4;  // cars a lane
static const int32_t LANE[NLANE][5] = {
    {112, 1, 256, 31, 256},
    {118, -1, 256, 46, 300},
    {92, 1, 150, -1, 640},
    {95, -1, 150, -1, 720},
};

// spot kernels: radius (Q8 LEDs) and the bump (1 - d²/R²)² at each distance, Q8
constexpr int32_t NRAD = 4;
static const int32_t RADQ[NRAD] = {272, 330, 400, 470};
static const int32_t BOFF[NRAD + 1] = {0, 273, 604, 1005, 1476};
static int16_t BUMP[1476];
// the glow a light leaves in the cloth round it, by distance squared in LEDs², out to 13 LEDs
constexpr int32_t GN = 169;
static int32_t GK[GN];
// the glow is kept on a grid of nodes four LEDs apart
constexpr int32_t NX = (W >> 2) + 1, NY = (H >> 2) + 1;
// tone: summed light to the LED's level
static uint8_t TM[4096];
// how bright the cloth looks by the slope of its fold (slope Q5, -255..255)
static int16_t SH[511];
// the weave's orders along each axis, Q8
static const int32_t E1[4] = {256, 124, 52, 20};
static int16_t SIN[4096];

constexpr int32_t MAXS = 72;  // lights drawn at once

static float weaveK = 0.0f, lampsK = 2.0f, drapeK = 0.0f, pitchK = 0.06f;
static bool tablesBuilt = false;

static uint16_t* ACC = nullptr;  // the frame's light, per channel
static int32_t* FD = nullptr;    // the fold's shading every fourth row
static int32_t* G = nullptr;     // the glow on its grid of nodes

// the three folds: phase (Q8 of a 4096 turn), its speed, depth (Q8)
static int32_t FP[3], FV[3], FA[3];
static int32_t SX[MAXS], SY[MAXS], SS[MAXS], SB[MAXS], SC[MAXS], SO[MAXS];  // SO: the farthest order that reaches the window
// the weave's orders this frame, brightest first: m, k, weight
static int32_t OM[48], OK[48], OW[48], OS[48];  // OS: which ring of orders
// windows: level, on, spectrum, timer, flicker
static int32_t WL[NWIN], WO[NWIN], WS[NWIN], WT[NWIN], WF[NWIN];
// cars, CPL a lane in the order they came: position (Q8), speed, cruising speed, length, kind, brake
static int32_t CN[NLANE], CP[NLANE * CPL], CV[NLANE * CPL], C0[NLANE * CPL], CL[NLANE * CPL], CK[NLANE * CPL], CB[NLANE * CPL], CT[NLANE];
static uint32_t rs = 1, tk = 0;
static int32_t acc = 0, init = 0, sig = 0, sigT = 0, gust = 0, gustA = 0, gustT = 0, sw = 0, swv = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static const int32_t SIGT[3] = {1500, 210, 1500};  // green, amber, red, ticks
static const int32_t FM[3] = {1328, -2096, 752};   // each fold's mean drift, Q8 of a 4096 turn a tick

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(int32_t a, int32_t b, int32_t c, int32_t v) {
  return v < 0 ? a + (b - a) * (v + 256) / 256 : b + (c - b) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n, y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
}

static void tables() {
  if (tablesBuilt) return;
  if (!ACC) {
    const size_t na = (size_t)W * H * 3 * 2, nf = (size_t)W * (H >> 2) * 4, ng = (size_t)NX * NY * 3 * 4;
    uint8_t* m = (uint8_t*)PFMem::alloc(na + nf + ng);
    if (!m) return;
    FD = (int32_t*)m;
    G = (int32_t*)(m + nf);
    ACC = (uint16_t*)(m + nf + ng);
  }
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((16LL * q * 16384) / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t i = 1; i <= 24; i++) RCP[i] = 65536 / i;
  for (int32_t i = 0; i < NSP; i++) ZR[i] = ZG[i] = ZB[i] = 0;
  for (int32_t i = 0; i < NSP; i++)
    for (int32_t k = SP0[i]; k < SP0[i + 1]; k++) {
      const int32_t* l = LINES[k];
      LAM[k] = l[0];
      LR[k] = l[1];
      LG[k] = l[2];
      LB[k] = l[3];
      LWT[k] = l[4];
      ZR[i] += (l[1] * l[4]) >> 8;
      ZG[i] += (l[2] * l[4]) >> 8;
      ZB[i] += (l[3] * l[4]) >> 8;
      if (k == SP0[i] || l[4] > LWT[ML[i]]) ML[i] = k;
    }
  for (int32_t i = 0; i < NRAD; i++) {
    const int32_t R = RADQ[i], R2 = R * R;
    for (int32_t d = 0; d <= R; d++) {
      const int32_t t = ((R2 - d * d) << 8) / R2;
      BUMP[BOFF[i] + d] = (int16_t)((t * t) >> 8);
    }
  }
  for (int32_t i = 0; i < GN; i++) {
    const int32_t u = 208 - isqrt(i << 8);
    GK[i] = u <= 0 ? 0 : (u * u * 256) / (208 * 208);
  }
  for (int32_t i = 0; i < 4096; i++) {
    const int32_t v = (i * 290) / (i + 120);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int32_t i = -255; i <= 255; i++) {
    const int32_t v = (8192 + 205 * i) / isqrt(1024 + i * i);
    SH[i + 255] = (int16_t)(v < 20 ? 20 : v > 320 ? 320 : v);
  }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

static void windowTick(int32_t i) {
  if (--WT[i] <= 0) {
    if (WO[i]) {
      WO[i] = 0;
      WT[i] = 900 + rndi(4200);
    } else {
      WO[i] = 1;
      WT[i] = 600 + rndi(3600);
      WS[i] = rndi(6) == 0 ? 9 : 2;
    }
  }
  int32_t tgt = WO[i] ? 256 : 0;
  if (WO[i] && WS[i] == 9) {
    // a television: the picture changes every few frames, and the room follows it softly
    if ((int32_t)(tk & 7) == (i & 7)) WF[i] = 120 + rndi(136);
    tgt = WF[i];
  }
  WL[i] += (tgt - WL[i]) >> 3;
}

static void carsTick() {
  for (int32_t l = 0; l < NLANE; l++) {
    const int32_t* L = LANE[l];
    const int32_t dir = L[1], o = l * CPL;
    int32_t n = CN[l];
    // cars leave past the far edge
    if (n > 0) {
      const int32_t p = CP[o];
      if ((dir > 0 && p - (CL[o] << 8) > (W + 8) << 8) || (dir < 0 && p + (CL[o] << 8) < -8 * 256)) {
        for (int32_t j = 1; j < n; j++) {
          CP[o + j - 1] = CP[o + j];
          CV[o + j - 1] = CV[o + j];
          C0[o + j - 1] = C0[o + j];
          CL[o + j - 1] = CL[o + j];
          CK[o + j - 1] = CK[o + j];
          CB[o + j - 1] = CB[o + j];
        }
        n--;
      }
    }
    // a new car comes in when the last one has cleared the way
    if (--CT[l] <= 0) {
      // the more lamps, the busier the street: a car every 23 seconds at 1, every six at 4
      const int32_t gap = 360000 / (k2 < 256 ? 256 : k2);
      CT[l] = (gap >> 1) + rndi(gap);
      const int32_t entry = dir > 0 ? -10 * 256 : (W + 10) << 8;
      const bool clear = n == 0 || (dir > 0 ? CP[o + n - 1] - (CL[o + n - 1] << 8) > entry + (4 << 8) : CP[o + n - 1] + (CL[o + n - 1] << 8) < entry - (4 << 8));
      if (k2 >= L[4] && n < CPL && clear) {
        const int32_t j = o + n;
        const bool bus = l < 2 && rndi(9) == 0;
        CP[j] = entry;
        C0[j] = l < 2 ? 22 + rndi(14) : 12 + rndi(8);
        if (bus) C0[j] = 18;
        CV[j] = C0[j];
        CL[j] = bus ? 22 : l < 2 ? 7 + rndi(3) : 5;
        CK[j] = bus ? 2 : rndi(2);
        CB[j] = 0;
        n++;
      }
    }
    CN[l] = n;
    // drive: keep to the cruising speed, stop for the signal, keep off the car ahead
    for (int32_t j = 0; j < n; j++) {
      const int32_t c = o + j;
      int32_t vt = C0[c];
      const int32_t front = CP[c];
      if (L[3] >= 0 && sig != 0) {
        const int32_t d = ((L[3] << 8) - front) * dir;
        if (d > -64 && d < 40 << 8) {
          const int32_t vs = d > 0 ? d >> 6 : 0;
          if (!(sig == 1 && d < 5 << 8 && CV[c] > 12) && vs < vt) vt = vs;
        }
      }
      if (j > 0) {
        const int32_t a = c - 1;
        const int32_t rear = CP[a] - dir * (CL[a] << 8);
        const int32_t gap = (rear - front) * dir - (3 << 8);
        const int32_t vf = gap > 0 ? gap >> 5 : 0;
        if (vf < vt) vt = vf;
      }
      const int32_t v = CV[c];
      if (v < vt) CV[c] = v + 1;
      else if (v > vt) CV[c] = v - 3 < vt ? vt : v - 3;
      const int32_t braking = CV[c] < C0[c] - 2 ? 256 : 0;
      CB[c] += (braking - CB[c]) >> 3;
      CP[c] += CV[c] * dir;
    }
  }
}

static void tick() {
  // the signal
  if (--sigT <= 0) {
    sig = (sig + 1) % 3;
    sigT = SIGT[sig];
  }
  for (int32_t i = 0; i < NWIN; i++) windowTick(i);
  carsTick();
  // the folds sway: each drifts at a speed that wanders round its mean, and deepens and slackens
  for (int32_t i = 0; i < 3; i++) {
    FV[i] += (FM[i] - FV[i]) / 128 + rndi(881) - 440;
    FP[i] = (FP[i] + FV[i]) & 0xfffff;
    int32_t a = FA[i] + (256 - FA[i]) / 512 + rndi(19) - 9;
    FA[i] = a < 64 ? 64 : a > 448 ? 448 : a;
  }
  // a draught fills the curtain now and then
  if (--gustT <= 0) {
    gustT = 2400 + rndi(3600);
    gustA = 256;
  }
  gust += (gustA - gust) >> 5;
  // the whole curtain sways, half a minute a swing and never the same swing twice
  swv += rndi(27) - 13 - (swv >> 8) - (sw >> 16);
  sw += swv;
  gustA -= gustA > 0 ? 2 : 0;
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &weaveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lampsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &drapeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pitchK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !ACC) return;
  k1 = knob256(weaveK, -256, 256);
  k2 = knob256(lampsK, 0, 1024);
  k3 = knob256(drapeK, -256, 256);
  k4 = knob256(pitchK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t i = 0; i < NWIN; i++) {
      WO[i] = rndi(2);
      WT[i] = 60 + rndi(3000);
      WS[i] = rndi(6) == 0 ? 9 : 2;
      WL[i] = WO[i] ? 256 : 0;
      WF[i] = 200;
    }
    sig = rndi(3);
    sigT = 1 + rndi(SIGT[sig]);
    for (int32_t l = 0; l < NLANE; l++) CT[l] = 1 + rndi(300);
    gustT = 1200 + rndi(3600);
    for (int32_t i = 0; i < 3; i++) {
      FP[i] = (int32_t)(rnd() & 0xfffffu);
      FV[i] = FM[i];
      FA[i] = 256;
    }
    tk = rnd() & 0xfffffu;
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void add3(int32_t o, int32_t r, int32_t g, int32_t b) {
  int32_t v = ACC[o] + r;
  ACC[o] = (uint16_t)(v > 65535 ? 65535 : v);
  v = ACC[o + 1] + g;
  ACC[o + 1] = (uint16_t)(v > 65535 ? 65535 : v);
  v = ACC[o + 2] + b;
  ACC[o + 2] = (uint16_t)(v > 65535 ? 65535 : v);
}

// one spot of light, centred at (px, py) Q8, kernel k, amplitude a colour
static void spot(int32_t px, int32_t py, int32_t k, int32_t ar, int32_t ag, int32_t ab) {
  const int32_t R = RADQ[k];
  const int16_t* bump = BUMP + BOFF[k];
  int32_t x0 = (px - R - 128 + 255) >> 8, x1 = (px + R - 128) >> 8;
  int32_t y0 = (py - R - 128 + 255) >> 8, y1 = (py + R - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t wy = bump[iabs((y << 8) + 128 - py)];
    if (wy == 0) continue;
    const int32_t fr = (ar * wy) >> 8, fg = (ag * wy) >> 8, fb = (ab * wy) >> 8;
    int32_t o = (y * W + x0) * 3;
    for (int32_t x = x0; x <= x1; x++, o += 3) {
      const int32_t wx = bump[iabs((x << 8) + 128 - px)];
      if (wx == 0) continue;
      add3(o, (fr * wx) >> 8, (fg * wx) >> 8, (fb * wx) >> 8);
    }
  }
}

// the glow in the cloth round a light, onto the grid of nodes
static void glow(int32_t px, int32_t py, int32_t gr, int32_t gg, int32_t gb) {
  const int32_t cx = px >> 8, cy = py >> 8;
  int32_t i0 = (cx - 13 + 3) >> 2, i1 = (cx + 13) >> 2, j0 = (cy - 13 + 3) >> 2, j1 = (cy + 13) >> 2;
  if (i0 < 0) i0 = 0;
  if (i1 > NX - 1) i1 = NX - 1;
  if (j0 < 0) j0 = 0;
  if (j1 > NY - 1) j1 = NY - 1;
  for (int32_t j = j0; j <= j1; j++) {
    const int32_t dy = ((j << 10) - py) >> 4;
    for (int32_t i = i0; i <= i1; i++) {
      const int32_t dx = ((i << 10) - px) >> 4;
      const int32_t d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= GN) continue;
      const int32_t k = GK[d2], o = (j * NX + i) * 3;
      G[o] += (gr * k) >> 8;
      G[o + 1] += (gg * k) >> 8;
      G[o + 2] += (gb * k) >> 8;
    }
  }
}

// a ring of colour round a light seen through a weave that has lost its order: the first order
// spread evenly round its circle, one circle a line, the whole drawn out sideways by the fold, laid
// down as spots 804/sp LEDs apart (643 a LED and a quarter, 402 two) and no wider than twice its height
static void ring(int32_t px, int32_t py, int32_t sx, int32_t R, int32_t sp, int32_t cr, int32_t cg, int32_t cb) {
  const int32_t a = (R * (sx > 512 ? 512 : sx)) >> 8;
  int32_t N = ((a + R) * sp) >> 16;
  N = N < 12 ? 12 : N > 400 ? 400 : N;
  const int32_t stp = 1048576 / N;
  for (int32_t j = 0, t8 = 0; j < N; j++, t8 += stp) {
    const int32_t t = t8 >> 8;
    const int32_t x = px + ((a * cs(t)) >> 14), y = py + ((R * sn(t)) >> 14);
    if (x < -256 || x > (W + 1) << 8 || y < -256 || y > (H + 1) << 8) continue;
    // a spot shared out over the four LEDs round it
    const int32_t ix = (x - 128) >> 8, iy = (y - 128) >> 8, fx = (x - 128) & 255, fy = (y - 128) & 255;
    if (ix >= 0 && ix < W - 1 && iy >= 0 && iy < H - 1) {
      // all four on the panel
      const int32_t o = (iy * W + ix) * 3;
      const int32_t w0 = ((256 - fx) * (256 - fy)) >> 8, w1 = (fx * (256 - fy)) >> 8, w2 = ((256 - fx) * fy) >> 8, w3 = (fx * fy) >> 8;
      add3(o, (cr * w0) >> 8, (cg * w0) >> 8, (cb * w0) >> 8);
      add3(o + 3, (cr * w1) >> 8, (cg * w1) >> 8, (cb * w1) >> 8);
      add3(o + W * 3, (cr * w2) >> 8, (cg * w2) >> 8, (cb * w2) >> 8);
      add3(o + W * 3 + 3, (cr * w3) >> 8, (cg * w3) >> 8, (cb * w3) >> 8);
      continue;
    }
    for (int32_t e = 0; e < 4; e++) {
      const int32_t xx = ix + (e & 1), yy = iy + (e >> 1);
      if (xx < 0 || xx > W - 1 || yy < 0 || yy > H - 1) continue;
      const int32_t w = (((e & 1) ? fx : 256 - fx) * ((e >> 1) ? fy : 256 - fy)) >> 8;
      add3((yy * W + xx) * 3, (cr * w) >> 8, (cg * w) >> 8, (cb * w) >> 8);
    }
  }
}

static inline int32_t fade(int32_t rank) { return rank < 0 ? 256 : k2 <= rank ? 0 : (k2 - rank) * 2 > 256 ? 256 : (k2 - rank) * 2; }

// gather this frame's lights
static int32_t gather() {
  int32_t n = 0;
  for (int32_t i = 0; i < NFIX; i++) {
    const int32_t* F = FIX[i];
    int32_t b = (F[3] * fade(F[4])) >> 8;
    if (b <= 0) continue;
    int32_t sp = F[2];
    if (i == 2) sp = sig == 0 ? 5 : sig == 1 ? 6 : 7;
    if (i == 4) {
      // the mast light breathes once every two seconds
      const int32_t p = sn((int32_t)(tk * 34u));
      b = p > 0 ? (b * (40 + (p >> 6))) >> 8 : (b * 40) >> 8;
    }
    SX[n] = (F[0] << 8) + 128;
    SY[n] = (F[1] << 8) + 128;
    SS[n] = sp;
    SB[n] = b;
    SC[n] = F[5];
    SO[n] = NO;
    n++;
  }
  for (int32_t i = 0; i < NWIN; i++) {
    const int32_t f = fade(WIN[i][2]);
    const int32_t b = (((WL[i] * f) >> 8) * 100) >> 8;
    if (b <= 2) continue;
    SX[n] = (WIN[i][0] << 8) + 128;
    SY[n] = (WIN[i][1] << 8) + 128;
    SS[n] = WS[i];
    SB[n] = b;
    SC[n] = 0;
    SO[n] = 1;  // a lit pane is broad: its far orders wash out
    n++;
  }
  for (int32_t l = 0; l < NLANE; l++) {
    const int32_t* L = LANE[l];
    const int32_t dir = L[1], sc = L[2], o = l * CPL;
    for (int32_t j = 0; j < CN[l] && n < MAXS - 8; j++) {
      const int32_t c = o + j;
      const int32_t front = CP[c], len = (CL[c] * sc) & ~255;  // Q8 LEDs
      const int32_t y = (L[0] << 8) + 128;
      // headlamp, seen from the side: only its nearest orders reach the window
      SX[n] = front;
      SY[n] = y;
      SS[n] = CK[c] == 1 ? 0 : 8;
      SB[n] = (170 * sc) >> 8;
      SC[n] = sc > 200 ? 1 : 0;
      SO[n] = 1;
      n++;
      // tail lamp, brighter while it brakes
      SX[n] = front - dir * len;
      SY[n] = y;
      SS[n] = 7;
      SB[n] = ((100 + ((CB[c] * 120) >> 8)) * sc) >> 8;
      SC[n] = 0;
      SO[n] = 1;
      n++;
      if (CK[c] == 2) {
        // a bus: its lit windows along the side
        for (int32_t w = 1; w <= 4; w++) {
          SX[n] = front - dir * (len * w / 5);
          SY[n] = y - (3 << 8);
          SS[n] = 2;
          SB[n] = 70;
          SC[n] = 0;
          SO[n] = 1;
          n++;
        }
      }
    }
  }
  return n;
}

// the folds, set once a frame
static int32_t fD = 0, fP1 = 0, fP2 = 0, fP3 = 0, fA1 = 0, fA2 = 0, fA3 = 0;
static inline int32_t slope(int32_t x, int32_t y) {
  const int32_t S = (fA1 * (sn(x * 160 + y * 9 + fP1) >> 4) + fA2 * (sn(x * 290 - y * 14 + fP2) >> 4) + fA3 * (sn(x * 96 + y * 5 + fP3) >> 4)) >> 8;
  return fD * S / 20480;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !ACC || !init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t n = gather();
  // the folds: how deep the cloth hangs, a draught deepening it, and how far each fold leans
  const int32_t D0 = at3(24, 300, 640, k3);
  fD = D0 + ((gust * (D0 + 200)) >> 8);  // fold slope, Q8
  const int32_t R0 = at3(6, 70, 200, k3);
  const int32_t RA = R0 + ((gust * (R0 + 120)) >> 8);  // lean, 4096 to the turn
  const int32_t SW = ((sw >> 8) * at3(30, 256, 420, k3)) >> 8;  // the sway's lean at the hem
  fP1 = FP[0] >> 8;
  fP2 = FP[1] >> 8;
  fP3 = FP[2] >> 8;
  fA1 = FA[0] * 10;
  fA2 = FA[1] * 6;
  fA3 = FA[2] * 4;
  const int32_t T4 = (int32_t)(((tk * 59u) >> 4) & 4095u), T5 = (int32_t)(((tk * 37u) >> 4) & 4095u), T6 = (int32_t)(((tk * 101u) >> 4) & 4095u);
  // the glow each light leaves in the cloth: the finer the thread, the more threads to catch it
  const int32_t hz = at3(140, 256, 420, k4);
  memset(G, 0, (size_t)NX * NY * 3 * 4);
  for (int32_t i = 0; i < n; i++) {
    const int32_t sp = SS[i], B = (SB[i] * hz) >> 8;
    glow(SX[i], SY[i], (ZR[sp] * B) >> 7, (ZG[sp] * B) >> 7, (ZB[sp] * B) >> 7);
  }
  // the fold's shading every fourth row: each face of a fold as bright as it is turned to the street
  for (int32_t yb = 0; yb < H >> 2; yb++)
    for (int32_t x = 0; x < W; x++) {
      int32_t sl = slope(x, (yb << 2) + 2) >> 3;
      sl = sl < -255 ? -255 : sl > 255 ? 255 : sl;
      FD[yb * W + x] = SH[sl + 255];
    }
  memset(ACC, 0, (size_t)W * H * 3 * 2);
  // the weave
  const int32_t th2 = k1 < 0 ? 683 + (1024 - 683) * -k1 / 256 : 683;
  const int32_t lc = k1 < 0 ? k1 + 256 : 256;
  const int32_t pw = k1 < 0 ? 256 + (70 - 256) * (k1 + 256) / 256 : 70;
  const int32_t dis = k1 > 0 ? k1 : 0;  // how far the threads have lost their order
  const int32_t pk = at3(960, 1900, 3600, k4);  // LEDs from a light to its first order at 550 nm, Q8
  const int32_t b2x = cs(th2) >> 6, b2y = sn(th2) >> 6;
  // each order's weight, the same for every light, kept brightest first
  int32_t no = 0;
  for (int32_t m = -NO; m <= NO; m++)
    for (int32_t k = -NO; k <= NO; k++) {
      if (m == 0 && k == 0) continue;
      const int32_t am = iabs(m), ak = iabs(k);
      int32_t w;
      if (k == 0) w = E1[am];
      else if (m == 0) w = E1[ak];
      else {
        const int32_t p = (((E1[am] * E1[ak]) >> 8) * pw) >> 8;
        w = m == -k ? p + (((E1[am] - p) * lc) >> 8) : p;
      }
      if (dis > 0) {
        // disorder takes the far orders first
        const int32_t od = am > ak ? am : ak;
        const int32_t f = 256 - dis * od;
        w = f <= 0 ? 0 : (w * f) >> 8;
      }
      if (w <= 0) continue;
      int32_t j = no++;
      while (j > 0 && OW[j - 1] < w) {
        OM[j] = OM[j - 1];
        OK[j] = OK[j - 1];
        OW[j] = OW[j - 1];
        OS[j] = OS[j - 1];
        j--;
      }
      OM[j] = m;
      OK[j] = k;
      OW[j] = w;
      OS[j] = am > ak ? am : ak;
    }
  for (int32_t i = 0; i < n; i++) {
    const int32_t B = SB[i], sp = SS[i], px = SX[i], py = SY[i];
    const int32_t lx = px >> 8, ly = py >> 8;
    // the fold in front of this light
    const int32_t sl = slope(lx < 0 ? 0 : lx > W - 1 ? W - 1 : lx, ly);
    const int32_t sx = isqrt(65536 + sl * sl);  // Q8
    const int32_t sy = 256 + ((gust * (sn(lx * 50 + ly * 7 + T6) >> 6)) >> 10);
    int32_t rt = RA * ((10 * sn(lx * 60 + T4) + 7 * sn(ly * 25 + T5)) >> 4) / 17408;
    rt = (rt + SW) * (ly + 64) / 192;
    const int32_t c = cs(rt), sr = sn(rt);
    // the two basis vectors of the lattice, Q8 LEDs at 550 nm
    const int32_t ux = (pk * sx) >> 8;
    const int32_t vx = (((b2x * pk) >> 8) * sx) >> 8, vy = (((b2y * pk) >> 8) * sy) >> 8;
    const int32_t a1x = (ux * c) >> 14, a1y = (ux * sr) >> 14;
    const int32_t a2x = (vx * c - vy * sr) >> 14, a2y = (vx * sr + vy * c) >> 14;
    // the light itself
    spot(px, py, SC[i] + 1, (ZR[sp] * B) >> 3, (ZG[sp] * B) >> 3, (ZB[sp] * B) >> 3);
    const int32_t l0 = SP0[sp], l1 = SP0[sp + 1];
    for (int32_t e = 0; e < no; e++) {
      const int32_t amp = (B * OW[e]) >> 8;
      if (amp < 12) break;
      if (OS[e] > SO[i]) continue;
      const int32_t ox = OM[e] * a1x + OK[e] * a2x, oy = OM[e] * a1y + OK[e] * a2y;
      // a spectrum without gaps lays each order down as a dash of colour from its first line to its
      // last, a spot at most a LED apart; a spectrum of lines as a spot a line
      const int32_t span = iabs(ox) > iabs(oy) ? iabs(ox) : iabs(oy);
      for (int32_t q = l0; q < l1; q++) {
        const int32_t nx = CONT[sp] && q + 1 < l1 ? q + 1 : q;
        int32_t ns = ((span * (LAM[nx] - LAM[q])) >> 16) + 1;
        if (ns > 24) ns = 24;
        const int32_t ts = RCP[ns];
        for (int32_t j = 0; j < ns; j++) {
          const int32_t t = (j * ts) >> 8;
          const int32_t lam = LAM[q] + (((LAM[nx] - LAM[q]) * t) >> 8);
          const int32_t x = px + ((ox * lam) >> 8), y = py + ((oy * lam) >> 8);
          if (x < -512 || x > (W + 2) << 8 || y < -512 || y > (H + 2) << 8) continue;
          const int32_t a = (amp * (LWT[q] + (((LWT[nx] - LWT[q]) * t) >> 8))) >> 8;
          const int32_t cr = LR[q] + (((LR[nx] - LR[q]) * t) >> 8), cg = LG[q] + (((LG[nx] - LG[q]) * t) >> 8), cb = LB[q] + (((LB[nx] - LB[q]) * t) >> 8);
          spot(x, y, 0, (a * cr * 5) >> 4, (a * cg * 5) >> 4, (a * cb * 5) >> 4);
        }
      }
    }
    if (dis > 0) {
      const int32_t ra = (((B * E1[1]) >> 8) * dis) >> 9;
      if (ra >= 30)
        for (int32_t q = l0; q < l1; q++) {
          const int32_t v = (((ra * LWT[q]) >> 8) * 240) >> 8;
          ring(px, py, sx, (pk * LAM[q]) >> 8, 643, (v * LR[q]) >> 2, (v * LG[q]) >> 2, (v * LB[q]) >> 2);
        }
      else if (ra >= 8) {
        // a faint light's ring in its own colour, at its strongest line, in beads two LEDs apart
        const int32_t v = (ra * 240) >> 8;
        ring(px, py, sx, (pk * LAM[ML[sp]]) >> 8, 402, (v * ZR[sp]) >> 2, (v * ZG[sp]) >> 2, (v * ZB[sp]) >> 2);
      }
    }
  }
  // the panel: the cloth, faintly lit by the street below and the sky above and by the glow, and the
  // light come through it, a row at a time into a row of levels
  int32_t rv[NX * 3], cl[W * 3];
  uint8_t row[W * 3];
  const uint16_t* acc3 = ACC;
  for (int32_t y = 0; y < H; y += 2) {
    // the cloth is smooth enough to work out once for two rows and, for the glow, two LEDs; the
    // folds are worked out for every column
    const int32_t br = 30 + ((y * 120) >> 7), bg = 40 + ((y * 60) >> 7), bb = 100 - ((y * 40) >> 7);
    const int32_t j = y >> 2, fy = y & 3;
    const int32_t* G0 = G + j * NX * 3;
    const int32_t* G1 = G0 + NX * 3;
    for (int32_t i = 0; i < NX * 3; i += 3) {
      rv[i] = br + G0[i] + (((G1[i] - G0[i]) * fy) >> 2);
      rv[i + 1] = bg + G0[i + 1] + (((G1[i + 1] - G0[i + 1]) * fy) >> 2);
      rv[i + 2] = bb + G0[i + 2] + (((G1[i + 2] - G0[i + 2]) * fy) >> 2);
    }
    const int32_t* fd = FD + j * W;
    for (int32_t x = 0; x < W; x += 2) {
      const int32_t i = (x >> 2) * 3, h = x & 2;
      const int32_t cr = rv[i] + (((rv[i + 3] - rv[i]) * h) >> 2);
      const int32_t cg = rv[i + 1] + (((rv[i + 4] - rv[i + 1]) * h) >> 2);
      const int32_t cb = rv[i + 2] + (((rv[i + 5] - rv[i + 2]) * h) >> 2);
      for (int32_t e = 0; e < 2; e++) {
        const int32_t f = fd[x + e], c = (x + e) * 3;
        cl[c] = (cr * f) >> 8;
        cl[c + 1] = (cg * f) >> 8;
        cl[c + 2] = (cb * f) >> 8;
      }
    }
    for (int32_t yy = y; yy < y + 2; yy++) {
      const uint16_t* a = acc3 + yy * W * 3;
      for (int32_t c = 0; c < W * 3; c++) {
        const int32_t v = (cl[c] + a[c]) >> 4;
        row[c] = TM[v > 4095 ? 4095 : v];
      }
      for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, yy, row[x * 3], row[x * 3 + 1], row[x * 3 + 2]);
    }
  }
  PFCanvas::present();
}

void setup() { tables(); }

}  // namespace Voile
