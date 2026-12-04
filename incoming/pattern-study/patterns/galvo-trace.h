// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Galvo Trace
// Author:  patternflow-lab
// Lineage: galvanometer laser scanner modelled as a damped second-order mirror, laser-show style; the drawing original, pattern round 332
// Twin:    incoming/pattern-study/patterns/galvo-trace.js (the JavaScript is the source of truth)
//
// The device's copy of Galvo Trace, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A millisecond of beam time is one step of two integer springs and one
// stamp of up to 12 points along the path the beam took, each point a compare
// of 25 LED times (49 for the violet beam), so a frame at 30 fps is 33 steps
// and a few thousand compares. Drawing is a 16-bit read, a subtraction and a
// 3-byte colour read for each of the 8192 LEDs, with no fade and no clear:
// the panel is the time buffer read at the present time. libm runs in setup()
// only, for the sine, the rounded-square ring and the colour and footprint
// tables, and not at all after it. setup() makes one 16 KB allocation for the
// times and the statics come to about 26 KB. The clocks are 32-bit integers
// that wrap by themselves. The first update runs 4000 steps at once so the
// trace is on the panel at the opening, a single stall of a few tens of
// milliseconds when the pattern is chosen.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GalvoTrace {
const char* NAME = "Galvo Trace";
const char* const KNOB_LABELS[4] = {"Corners", "Inertia", "Damping", "Flyback"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int STEP = 1000;     // us of beam time in one substep
constexpr int NQ = 1200;       // age steps of 4 ms in the colour table: 4.8 s
constexpr int PENN = 400;      // footprint tables: 1/32 LED^2 a step, out to 12.5 LED^2
constexpr int RAMP = 96;       // substeps the command takes along one side
constexpr int HOLD = 22;       // and waits at the corner
constexpr int HOPT = 140;      // substeps a jump takes
constexpr int PRIME = 4000;
constexpr int MAXSTAMP = 12;
constexpr int EMAX = 100 << 20;
constexpr int UMAX = 12 << 20;
constexpr int PMAX = 150 << 20;
constexpr uint32_t RATE_BX = 380000u;
constexpr uint32_t RATE_BY = 240000u;
constexpr int RX10 = 38912;
constexpr int RY10 = 79872;
constexpr float SQP = 8.0f;
constexpr float OMA = 0.33f;
constexpr float OMB = 0.99f;
constexpr uint32_t RATE_V = 26843u;
constexpr uint32_t RATE_OX = 151000u;
constexpr uint32_t RATE_OY = 97000u;
constexpr int OXA = 9216;
constexpr int OYA = 18432;
constexpr int AMPV = 4500;
constexpr float LT = 1.25f;
constexpr int TSREF = 3604;  // the natural frequency, as OM, above which the beam keeps its pace
constexpr int TSMAX = 640;
constexpr float LTH = 4.5f;
constexpr float PHE = 3.0f, PHS = 1.6f;
constexpr int FXC = 3700, FXA = 396, FYC = 3640, FYA = 456;

// knobs, opening where the Lab opens them
float corners = 7.0f;
float inertia = 2.0f;
float damping = 0.0f;
float flyback = 0.06f;

int16_t SIN[1024];
int16_t SQX[1024];
int16_t SQY[1024];
int32_t OM[130];
int32_t ZT[66];
const int GNX[5][3] = {
  {249, 258, 285},
  {242, 254, 293},
  {233, 250, 303},
  {235, 252, 305},
  {205, 239, 341},
};
const int GNY[5][3] = {
  {243, 255, 293},
  {233, 250, 304},
  {222, 245, 320},
  {221, 243, 315},
  {189, 237, 385},
};
uint8_t LUT[2 * NQ * 3];
uint16_t PEN[PENN];
uint16_t PENH[PENN];
int32_t RECIP[MAXSTAMP + 1];
uint16_t* ts = nullptr;  // when each LED was last lit, in 4 ms, and by which beam; from PFMem

uint32_t tick = 0;
int acc = 0;
bool primed = false;
int px = 0, py = 0, ux = 0, uy = 0, cx = 0, cy = 0, bx = 8192, by = 16384;
int ax = 0, ay = 0, tx = 0, ty = 0, mt = 0, ramp = 0;
int kx = 0, ky = 0, dx = 0, dy = 0, gx = 256, gy = 256, tsc = 256, hopPen = NQ, nWant = 7;
uint32_t phR = 0x1234abcdu, phBX = 0x6a09e667u, phBY = 0x3c6ef372u, phV = 0x2545f491u, phOX = 0x51ed270bu, phOY = 0x7f4a7c15u;
int fn = 7, fk = 2, fg = 1, fL = 7, dir = 1, off = 0, loops = 0, newFig = 1;
uint32_t rate = 113000u;
int sx = 256, sy = 256, rampLen = RAMP;
int cur = 0, loopStart = 0, phase = 0, stepV = 2, loopLeft = 0, hop = 1, mleft = 0;

inline uint32_t rnd32() { return esp_random(); }
inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }
inline int iabs(int v) { return v < 0 ? -v : v; }

int gcdi(int a, int b) {
  while (b) {
    const int t = a % b;
    a = b;
    b = t;
  }
  return a;
}

void startFigure(bool first) {
  const int n = nWant;
  fn = n;
  const int kmax = (n - 1) >> 1;
  int k = 2 + (int)((rnd32() >> 16) % (uint32_t)(kmax - 1));
  if (!first && k == fk) k = 2 + ((k - 1) % (kmax - 1));
  fk = k;
  fg = gcdi(n, k);
  fL = n / fg;
  const uint32_t r = rnd32();
  dir = (r >> 31) ? 1 : -1;
  off = (int)((r >> 12) & 1023u);
  loops = (2 + (int)((rnd32() >> 16) % 3u)) * fg;
  // this figure's own turn rate, size and speed
  const uint32_t q = rnd32();
  rate = 60000u + (q & 31u) * 3500u;
  sx = 216 + (int)((q >> 5) & 15u) * 2 + 10;
  sy = 216 + (int)((q >> 9) & 15u) * 2 + 10;
  rampLen = 84 + (int)((q >> 13) & 15u) * 2;
  newFig = 1;
  phase = 1;
  loopLeft = 0;
  mleft = 0;
}

// where the beam is told to go: vertex cur of the figure now
void aim() {
  const int n = fn;
  const int a = (off + dir * (int)(phR >> 22) + (((cur << 10) + (n >> 1)) / n)) & 1023;
  const int fx = FXC + ((FXA * SIN[phBX >> 22]) >> 14);
  const int fy = FYC + ((FYA * SIN[phBY >> 22]) >> 14);
  const int rx = (((RX10 * fx) >> 12) * sx) >> 8;
  const int ry = (((RY10 * fy) >> 12) * sy) >> 8;
  // each corner breathes on a clock of its own
  const int rf = 16384 + ((AMPV * SIN[(phV * (uint32_t)(3 + 2 * cur) + (uint32_t)cur * 0x9e3779b9u) >> 22]) >> 14);
  const int x = (((rx * SQX[a]) >> 14) * rf) >> 14;
  const int y = (((ry * SQY[a]) >> 14) * rf) >> 14;
  // the whole figure drifts about the middle of the panel
  tx = ((x * gx) >> 8) + ((OXA * SIN[phOX >> 22]) >> 14);
  ty = ((y * gy) >> 8) + ((OYA * SIN[phOY >> 22]) >> 14);
}

// a jump: the command goes at once to vertex cur, and the beam follows
void jump() {
  hop = 1;
  mleft = (HOPT * tsc) >> 8;
  ramp = 0;
  mt = 0;
  aim();
  ax = tx;
  ay = ty;
}

void nextMove() {
  if (loopLeft > 0) {
    loopLeft--;
    cur = (cur + stepV) % fn;
    hop = 0;
    // the side's length against a pentagram's: the beam keeps something like one speed whichever figure it draws
    const int r = (SIN[(512 * fk) / fn] * 1024) / 15582;
    const int len = (rampLen * r) >> 10;
    mleft = ((len + HOLD) * tsc) >> 8;
    ramp = (len * tsc) >> 8;
    mt = 0;
    ax = tx;
    ay = ty;
    aim();
  } else if (phase == 0 && fL >= 4) {
    // the first arm is drawn: back to where the loop began, to draw the other arm in reverse
    phase = 1;
    cur = loopStart;
    stepV = fn - fk;
    loopLeft = fL - (fL >> 1);
    jump();
  } else {
    if (!newFig && --loops <= 0) startFigure(false);
    if (newFig) {
      cur = (int)((rnd32() >> 16) % (uint32_t)fn);
      newFig = 0;
    } else {
      // a chord that is not a side of the figure
      const int n = fn, g = fg, kk = imin(fk, n - fk);
      int c1 = 0, c2 = 0;
      for (int c = n >> 1; c >= 1; c--) {
        if (c == kk || (g > 1 && c % g == 0)) continue;
        if (!c1) c1 = c;
        else {
          c2 = c;
          break;
        }
      }
      const uint32_t r = rnd32();
      const int c = ((r & 1u) && c2) ? c2 : c1;
      cur = ((r >> 1) & 1u) ? (cur + c) % n : (cur + n - c) % n;
    }
    loopStart = cur;
    phase = 0;
    stepV = fk;
    loopLeft = fL >= 4 ? fL >> 1 : fL;
    jump();
  }
}

// Light the LEDs near a point of the beam's path: x8, y8 in 1/256 LED. A LED
// takes the time it would have been lit 'pen' steps ago, so the core of the
// beam is white and its edge already green, and only the newest stamp stays.
inline void stamp(int x8, int y8, int extra, int kind) {
  const uint32_t tq = tick >> 2;
  const int r = kind ? 3 : 2, cx0 = (x8 >> 8) - r, cy0 = (y8 >> 8) - r;
  for (int j = 0; j <= 2 * r; j++) {
    const int cyy = cy0 + j;
    if (cyy < 0 || cyy >= FRAME_H) continue;
    const int ddy = cyy * 256 + 128 - y8, dy2 = ddy * ddy;
    for (int i = 0; i <= 2 * r; i++) {
      const int cxx = cx0 + i;
      if (cxx < 0 || cxx >= FRAME_W) continue;
      const int ddx = cxx * 256 + 128 - x8;
      const int d = (ddx * ddx + dy2) >> 11;
      if (d >= PENN) continue;
      const int pen = (int)(kind ? PENH[d] : PEN[d]) + extra;
      if (pen >= NQ) continue;
      const int k = cyy * FRAME_W + cxx;
      if ((uint32_t)pen < ((tq - ts[k]) & 0x7fffu)) ts[k] = (uint16_t)(((tq - (uint32_t)pen) & 0x7fffu) | ((uint32_t)kind << 15));
    }
  }
}

inline void stampLine(int x0, int y0, int x1, int y1, int extra, int kind) {
  const int ddx = x1 - x0, ddy = y1 - y0;
  const int m = imax(iabs(ddx), iabs(ddy));
  int ns = 1 + (m >> 8);
  if (ns > MAXSTAMP) ns = MAXSTAMP;
  const int r = RECIP[ns];
  for (int i = 1; i <= ns; i++) {
    const int w = i * r;
    stamp(x0 + ((ddx * w) >> 16), y0 + ((ddy * w) >> 16), extra, kind);
  }
}

void step() {
  tick++;
  phR += rate;
  phBX += RATE_BX;
  phBY += RATE_BY;
  phV += RATE_V;
  phOX += RATE_OX;
  phOY += RATE_OY;
  if (--mleft <= 0) nextMove();
  if (mt < ramp) {
    mt++;
    const int w = (mt << 12) / ramp;
    cx = (ax + (((tx - ax) * w) >> 12)) * 1024;
    cy = (ay + (((ty - ay) * w) >> 12)) * 1024;
  } else {
    cx = tx * 1024;
    cy = ty * 1024;
  }

  int e = cx - px;
  e = e < -EMAX ? -EMAX : e > EMAX ? EMAX : e;
  int u = ux + (((e >> 10) * kx) >> 10) - ((((ux + 128) >> 8) * dx) >> 8);
  u = u < -UMAX ? -UMAX : u > UMAX ? UMAX : u;
  ux = u;
  int p = px + u;
  px = p < -PMAX ? -PMAX : p > PMAX ? PMAX : p;
  e = cy - py;
  e = e < -EMAX ? -EMAX : e > EMAX ? EMAX : e;
  u = uy + (((e >> 10) * ky) >> 10) - ((((uy + 128) >> 8) * dy) >> 8);
  u = u < -UMAX ? -UMAX : u > UMAX ? UMAX : u;
  uy = u;
  p = py + u;
  py = p < -PMAX ? -PMAX : p > PMAX ? PMAX : p;

  const int x8 = 8192 + (px >> 12), y8 = 16384 + (py >> 12);
  if (!hop) stampLine(bx, by, x8, y8, 0, 0);
  else if (hopPen < NQ) stampLine(bx, by, x8, y8, hopPen, 1);
  bx = x8;
  by = y8;

  // every 8192 quanta, LEDs dark for long enough are pinned dark so their age cannot wrap round to young
  if ((tick & 0x7fffu) == 0) {
    const uint32_t tq = tick >> 2;
    for (int i = 0; i < FRAME_W * FRAME_H; i++)
      if (((tq - ts[i]) & 0x7fffu) >= (uint32_t)NQ) ts[i] = (uint16_t)((tq - (uint32_t)NQ) & 0x7fffu);
  }
}

inline int gainOf(const int (*t)[3], int i, int j, int f, int g) {
  const int a = t[i][j] + (((t[i][j + 1] - t[i][j]) * g) >> 8);
  const int b = t[i + 1][j] + (((t[i + 1][j + 1] - t[i + 1][j]) * g) >> 8);
  return a + (((b - a) * f) >> 8);
}

inline int lerpTab(const int32_t* tab, int t) {
  const int i = t >> 8, f = t & 255;
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 8);
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const float a = (float)i * (TWO_PI / 1024.0f);
    SIN[i] = (int16_t)PFMath::ifloor(sinf(a) * 16384.0f + 0.5f);
    const float c = cosf(a), s = sinf(a);
    const float m = powf(powf(fabsf(c), SQP) + powf(fabsf(s), SQP), 1.0f / SQP);
    SQX[i] = (int16_t)PFMath::ifloor(c / m * 16384.0f + 0.5f);
    SQY[i] = (int16_t)PFMath::ifloor(s / m * 16384.0f + 0.5f);
  }
  for (int i = 0; i < 130; i++) OM[i] = (int32_t)PFMath::ifloor(85.0f * powf(2.0f, -(i <= 64 ? OMA * (float)i / 32.0f : OMA * 2.0f + OMB * (float)(i - 64) / 32.0f)) * 0.001f * 65536.0f + 0.5f);
  for (int i = 0; i < 66; i++) ZT[i] = (int32_t)PFMath::ifloor((0.25f + 0.75f * powf((float)i / 64.0f, 2.2f)) * 65536.0f + 0.5f);

  static float LUM[NQ], LUMH[NQ];
  for (int a = 0; a < NQ; a++) {
    const float t = (float)a * 0.004f, edge = 1.0f - powf((float)a / (float)NQ, 6.0f);
    LUM[a] = expf(-powf(t / LT, 1.4f)) * edge;
    LUMH[a] = expf(-powf(t / LTH, 1.2f)) * edge;
  }
  {
    static const float AT[7] = {0.0f, 0.025f, 0.08f, 0.35f, 0.9f, 2.0f, 4.8f};
    // laser green, white at the head, cooling to teal; and the second beam, a violet blue, for the flyback
    static const float K[2][7][3] = {
      {{240, 255, 240}, {160, 255, 190}, {50, 255, 90}, {0, 235, 120}, {0, 190, 150}, {0, 120, 150}, {0, 90, 130}},
      {{255, 240, 255}, {215, 170, 255}, {185, 125, 255}, {160, 100, 255}, {135, 80, 245}, {100, 55, 205}, {65, 35, 160}},
    };
    for (int a = 0; a < NQ; a++) {
      const float t = (float)a * 0.004f;
      int s = 0;
      while (s < 5 && t >= AT[s + 1]) s++;
      const float u = (t - AT[s]) / (AT[s + 1] - AT[s]);
      for (int b = 0; b < 2; b++)
        for (int c = 0; c < 3; c++)
          LUT[(b * NQ + a) * 3 + c] = (uint8_t)PFMath::ifloor((K[b][s][c] + (K[b][s + 1][c] - K[b][s][c]) * u) * (b ? LUMH[a] : LUM[a]) + 0.5f);
    }
    for (int i = 0; i < PENN; i++) {
      const float d = sqrtf(((float)i + 0.5f) / 32.0f);
      for (int b = 0; b < 2; b++) {
        float p = ((b ? PHE : 1.8f) - d) / (b ? PHS : 1.1f);
        p = p < 0.0f ? 0.0f : p > 1.0f ? 1.0f : p;
        p = p * p * (3.0f - 2.0f * p);
        const float* lum = b ? LUMH : LUM;
        int a = 0;
        while (a < NQ && lum[a] > p) a++;
        (b ? PENH : PEN)[i] = (uint16_t)(p < 0.02f ? NQ : a);
      }
    }
  }
  for (int i = 1; i <= MAXSTAMP; i++) RECIP[i] = 65536 / i;
  RECIP[0] = 0;

  ts = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(uint16_t));
  if (ts)
    for (int i = 0; i < FRAME_W * FRAME_H; i++) ts[i] = (uint16_t)(32768 - NQ);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &corners, 7.0f, 12.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &inertia, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &damping, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flyback, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ts) return;

  int n = PFMath::ifloor(corners + 0.5f);
  n = n < 7 ? 7 : n > 12 ? 12 : n;
  const float k2 = inertia < 0.0f ? 0.0f : inertia > 4.0f ? 4.0f : inertia;
  const float k3 = damping < -1.0f ? -1.0f : damping > 1.0f ? 1.0f : damping;
  const float k4 = flyback < 0.0f ? 0.0f : flyback > 1.0f ? 1.0f : flyback;
  const int t2 = PFMath::ifloor(k2 * 8192.0f);
  const int om = lerpTab(OM, t2);
  const int omy = (om * 13107) >> 14;
  const int zt = lerpTab(ZT, PFMath::ifloor((k3 + 1.0f) * 8192.0f));
  kx = (om * om) >> 12;
  ky = (omy * omy) >> 12;
  dx = (zt * om) >> 15;
  dy = (zt * omy) >> 15;
  // a heavy mirror is given more time on each side, so it can get there
  tsc = imin(TSMAX, imax(256, (TSREF * 256) / om));
  {
    const int i = imin(3, PFMath::ifloor(k2)), j = imin(1, PFMath::ifloor(k3 + 1.0f));
    const int f = PFMath::ifloor((k2 - (float)i) * 256.0f), g = PFMath::ifloor((k3 + 1.0f - (float)j) * 256.0f);
    gx = gainOf(GNX, i, j, f, g);
    gy = gainOf(GNY, i, j, f, g);
  }
  const float f = k4 <= 0.08f ? 0.0f : (k4 - 0.08f) / 0.84f;
  const int fq = imin(256, PFMath::ifloor(f * 256.0f));
  hopPen = fq <= 0 ? NQ : NQ - ((NQ * fq) >> 8);
  nWant = n;

  if (!primed) {
    primed = true;
    startFigure(true);
    for (int i = 0; i < PRIME; i++) step();
  } else if (n != fn) {
    startFigure(false);
  }

  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed || !ts) {
    PFCanvas::present();
    return;
  }
  const uint32_t tq = tick >> 2;
  int i = 0;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint32_t v = ts[i++];
      const int age = (int)((tq - v) & 0x7fffu);
      if (age >= NQ) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
      } else {
        const int o = (((int)(v >> 15)) * NQ + age) * 3;
        PFCanvas::setPixel(x, y, LUT[o], LUT[o + 1], LUT[o + 2]);
      }
    }
  PFCanvas::present();
}
}  // namespace GalvoTrace
