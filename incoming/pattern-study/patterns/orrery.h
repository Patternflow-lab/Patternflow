// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Orrery
// Author:  patternflow-lab
// Lineage: the orrery, the clockwork model of the planets (George Graham and Thomas Tompion, c. 1704, year from memory); the gear sets, the tilt and the drawing original, pattern round 344
// Twin:    incoming/pattern-study/patterns/orrery.js (the JavaScript is the source of truth)
//
// The device's copy of Orrery, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The picture is built in a 24 KB frame buffer from PFMem and sent once.
// A frame fills the 8192 LEDs from a ground row and a halo table (one read,
// three multiplies), then paints over them: the table a row at a time from a
// squared-distance table, the sun and the planets as discs of 5 to 7 LED
// across (a sphere read is two multiplies for its place on the ball and one
// square-root table read, a mix is three more), the arms, the stem, the
// glints and the gear spokes as tapering lines that cover a LED a column, and
// the three gears, whose teeth cost one arctangent table read and one
// multiply a LED. No libm call runs after setup() and no float reaches a LED.
// setup() builds a 1024-step sine, a square-root table, an arctangent table,
// the halo, the corona, the table's colours and the sun's colours (9.5 KB of
// statics) and allocates the frame (24 KB) and the orbit mask (8 KB) once.
// The heaviest setting, eight planets with three beads each, costs about a
// third more than the opening. The clocks are 32-bit integers that gain a
// whole number of steps a microsecond and wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Orrery {
const char* NAME = "Orrery";
const char* const KNOB_LABELS[4] = {"Planets", "Train", "Tilt", "Moons"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int CXQ = 8192;  // the axis of the table, x = 32 LED, Q8 LED
constexpr int YC = 50;     // the table's centre row
constexpr int HUBH = 8;    // the arms stand this many LED above the table
constexpr int RT = 30;     // table radius
constexpr int RMIN = 9;
constexpr int RMAX = 24;
constexpr int CYG2 = 227;  // the gears' centre row, in half LED
constexpr int US_MAX = 250000;
constexpr int THR = 2949;  // a conjunction glint shows inside this angle, Q16 turns (16 degrees)
constexpr float TWO_PI_F = 6.2831853f;

// knobs, opening where the Lab opens them
float planets = 0.0f;
float train = 2.0f;
float tilt = 0.0f;
float moons = 0.06f;

// gear sets, Q12 turns per 47.7 s, innermost first: golden, solar, harmonic, resonant chain
const int32_t SETS[4][8] = {
    {24576, 19320, 15189, 11941, 9387, 7380, 5802, 4561},
    {23347, 15155, 12288, 9257, 4014, 2662, 1679, 1229},
    {32768, 28672, 24576, 20480, 16384, 12288, 8192, 4096},
    {32768, 24576, 16384, 12288, 8192, 6144, 4096, 3072},
};
// every planet's rate is a hair off its set's, Q12 of the rate
const int32_t DET[8] = {46, -36, 56, -25, 40, -50, 30, -42};
// planet diameter by count, Q8 LED, and by rank, Q8
const int32_t DIAN[9] = {0, 0, 1792, 1741, 1638, 1536, 1434, 1331, 1229};
const int32_t SIZE_R[8] = {218, 243, 256, 230, 287, 276, 251, 256};
const uint32_t JEWEL[8] = {0x3c78ffu, 0xeb2850u, 0x28cd78u, 0xaf55ebu, 0x46d7e1u, 0xfa7dafu, 0xc3e650u, 0xffaf28u};
constexpr int MOONR = 512;  // a moon bead's radius, Q8 LED
const int32_t MOONRATE[8] = {430, 467, 504, 541, 578, 615, 652, 689};
// the turned column under the table: fraction of its length (Q8) and half width (Q8 LED)
const int32_t COL_F[11] = {0, 12, 14, 70, 120, 170, 196, 198, 214, 216, 256};
const int32_t COL_W[11] = {820, 820, 410, 410, 760, 410, 410, 860, 860, 410, 410};
// a gear's rim radius for a tooth count, in half LED
const int32_t RB2[24] = {-1, 0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24};
constexpr uint32_t RING = 0xe4b256u;
constexpr uint32_t BRASS = 0xb88030u, BRASS_HI = 0xffd678u, BRASS_LO = 0x6e4e1cu;
constexpr uint32_t GLINT_HI = 0xfff4ccu;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint16_t SQ[513];      // sqrt(i / 256), Q8
uint8_t AT[257];       // atan(i / 256) in 1/1024 turn
uint8_t GROUND[H * 3];
uint8_t HALO[1152];
uint8_t CORONA[1152];
uint8_t SURF[451 * 3];
uint8_t SUNCOL[257 * 3];

uint8_t* fb = nullptr;    // the frame being built, 64 by 128 by 3, from PFMem
uint8_t* mask = nullptr;  // the orbit bands, 64 by 128, from PFMem

bool ready = false;
uint32_t ph[8], mph[8];
int32_t rcur[8], dcur[8];  // orbit radius and planet diameter now, Q8 LED
int n = 5, alphaT = 100, moonE = 0;
int nA = 0, nB = 0, nC = 0;
uint32_t phB = 0, phC = 0, sunA = 0, sunB = 0x5a827999u;
int order[9], key[9];

inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
inline int iabs(int v) { return v < 0 ? -v : v; }

void setup() {
  for (int i = 0; i < 1024; i++) SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI_F / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 513; i++) SQ[i] = (uint16_t)PFMath::ifloor(sqrtf((float)i / 256.0f) * 256.0f + 0.5f);
  for (int i = 0; i < 257; i++) AT[i] = (uint8_t)PFMath::ifloor(atanf((float)i / 256.0f) * (1024.0f / TWO_PI_F) + 0.5f);
  for (int y = 0; y < H; y++) {
    GROUND[y * 3] = (uint8_t)(8 - ((4 * y + 63) / 127));
    GROUND[y * 3 + 1] = (uint8_t)(24 - ((12 * y + 63) / 127));
    GROUND[y * 3 + 2] = (uint8_t)(32 - ((16 * y + 63) / 127));
  }
  for (int i = 0; i < 1152; i++) {
    const float d = sqrtf((float)(i * 2));
    float f = 1.0f - d / 48.0f;
    f = f < 0.0f ? 0.0f : f;
    HALO[i] = (uint8_t)PFMath::ifloor(255.0f * 0.8f * expf(-((d / 20.0f) * (d / 20.0f))) * f + 0.5f);
  }
  for (int i = 0; i < 1152; i++) {
    const float d = sqrtf((float)i * 8192.0f) / 256.0f;
    const float g = 0.55f * expf(-((d / 6.0f) * (d / 6.0f))) + 0.25f * expf(-d / 10.0f);
    float v = 255.0f * g * (1.0f - d / 12.0f) * (1.0f - d / 12.0f) * 1.6f;
    v = v > 255.0f ? 255.0f : v;
    CORONA[i] = d >= 12.0f ? 0 : (uint8_t)PFMath::ifloor(v + 0.5f);
  }
  {
    static const int TEAL[3] = {8, 30, 38}, WARM[3] = {78, 58, 30};
    for (int i = 0; i < 451; i++) {
      const float d = sqrtf((float)(i * 2));
      int c[3];
      if (d > 29.3f) {
        c[0] = 108; c[1] = 76; c[2] = 30;
      } else if (d > 28.1f) {
        c[0] = 176; c[1] = 128; c[2] = 50;
      } else {
        const float g = powf(1.0f - d / 28.0f, 3.2f);
        for (int k = 0; k < 3; k++) c[k] = PFMath::ifloor((float)TEAL[k] + (float)(WARM[k] - TEAL[k]) * g + 0.5f);
      }
      SURF[i * 3] = (uint8_t)c[0];
      SURF[i * 3 + 1] = (uint8_t)c[1];
      SURF[i * 3 + 2] = (uint8_t)c[2];
    }
  }
  {
    static const int ST[4][4] = {{0, 255, 252, 225}, {96, 255, 214, 92}, {192, 255, 132, 34}, {256, 205, 60, 18}};
    for (int i = 0; i < 257; i++) {
      int s = 0;
      while (s < 2 && i > ST[s + 1][0]) s++;
      for (int k = 0; k < 3; k++)
        SUNCOL[i * 3 + k] = (uint8_t)(ST[s][k + 1] + (((ST[s + 1][k + 1] - ST[s][k + 1]) * (i - ST[s][0])) / (ST[s + 1][0] - ST[s][0])));
    }
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!mask) mask = (uint8_t*)PFMem::alloc(W * H);
  ready = false;
  for (int i = 0; i < 8; i++) {
    ph[i] = 0;
    mph[i] = 0;
    rcur[i] = 0;
    dcur[i] = 0;
  }
  for (int i = 0; i < 9; i++) {
    order[i] = 0;
    key[i] = 0;
  }
  n = 5;
  alphaT = 100;
  moonE = 0;
  nA = nB = nC = 0;
  phB = phC = 0;
  sunA = 0;
  sunB = 0x5a827999u;
}

// one step of the clocks, in microseconds, with the knobs as they stand
void advance(int us) {
  const bool first = !ready;
  const int nn = clampi(5 + PFMath::ifloor(PFMath::clamp(planets, -3.0f, 3.0f) + 0.5f), 2, 8);
  const int trainQ = PFMath::ifloor(PFMath::clamp(train, 0.0f, 3.0f) * 256.0f + 0.5f);
  const int tiltQ = PFMath::ifloor(PFMath::clamp(tilt, -1.0f, 1.0f) * 256.0f + 0.5f);
  moonE = PFMath::ifloor((PFMath::clamp(moons, -0.4f, 2.6f) + 0.4f) * 256.0f + 0.5f);
  alphaT = tiltQ < 0 ? 100 + ((100 * tiltQ) >> 8) : 100 + ((122 * tiltQ) >> 8);
  n = nn;

  const int a = trainQ >= 768 ? 2 : trainQ >> 8;
  const int t = trainQ - a * 256;
  const int32_t* sa = SETS[a];
  const int32_t* sb = SETS[a + 1];
  const int x = us * 90;
  int F[8];
  int inc0 = 0;
  for (int i = 0; i < 8; i++) {
    const int s = i < nn ? (i * 14 + (nn - 1)) / (2 * (nn - 1)) : 7;
    const int f = (sa[s] * (256 - t) + sb[s] * t) >> 8;
    F[i] = f;
    const int fd = f + ((f * DET[i]) >> 12);
    const int inc = (x >> 12) * fd + (((x & 4095) * fd) >> 12);
    if (i == 0) inc0 = inc;
    if (first) {
      // open a third of the gear set's turn on, so that the arms stand in a star of three rays and not in one line
      ph[i] = (uint32_t)f * 349525u;
      mph[i] = (uint32_t)(i + 1) * 0x9e3779b9u;
    }
    ph[i] += (uint32_t)inc;
    mph[i] += (uint32_t)us * (uint32_t)MOONRATE[i];
    const int rt = i < nn ? RMIN * 256 + (((RMAX - RMIN) * 256 * i) / (nn - 1)) : RMAX * 256;
    const int dtg = i < nn ? clampi((DIAN[nn] * SIZE_R[i]) >> 8, 1024, 1792) : 0;
    if (first) {
      rcur[i] = rt;
      dcur[i] = dtg;
    } else {
      const int sr = (us * 6291) >> 20, sd = (us * 3355) >> 10 >> 10;
      rcur[i] += clampi(rt - rcur[i], -sr, sr);
      dcur[i] += clampi(dtg - dcur[i], -sd, sd);
    }
  }
  sunA += (uint32_t)us * 1867u;
  sunB += (uint32_t)us * 1161u;

  // the gears: the middle one is the innermost planet's, the two beside it turn the other way at the ratio of the next two
  const int fA = F[0], fB = F[1], fC = F[2];
  const int fMin = fB < fC ? fB : fC;
  const int gA = clampi((22 * fMin) / fA, 6, 12);
  const int gB = clampi((2 * gA * fA + fB) / (2 * fB), 6, 22);
  const int gC = clampi((2 * gA * fA + fC) / (2 * fC), 6, 22);
  if (gA != nA || gB != nB || gC != nC) {
    // new tooth counts: put the two gears where their teeth go into the middle one's gaps
    const uint32_t tA = ph[0] * (uint32_t)gA;
    phB = (((uint32_t)(gA & 1) << 31) - tA) / (uint32_t)gB;
    phC = (((uint32_t)(gC & 1) << 31) - tA) / (uint32_t)gC;
    nA = gA;
    nB = gB;
    nC = gC;
  } else {
    phB -= ((uint32_t)inc0 * (uint32_t)nA) / (uint32_t)nB;
    phC -= ((uint32_t)inc0 * (uint32_t)nA) / (uint32_t)nC;
  }
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &planets, -3.0f, 3.0f, 6.0f / 48.0f);
  PFParams::apply(input, 1, &train, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &tilt, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &moons, -0.4f, 2.6f, 3.0f / 48.0f);
  const int us = clampi((int)(dt * 1000000.0f + 0.5f), 0, US_MAX);
  advance(us);
}

// ---- pixels -----------------------------------------------------------

inline void mix(int x, int y, uint32_t c, int a) {
  if (a <= 0 || x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* p = fb + (y * W + x) * 3;
  p[0] = (uint8_t)(p[0] + ((((int)((c >> 16) & 255) - p[0]) * a) >> 8));
  p[1] = (uint8_t)(p[1] + ((((int)((c >> 8) & 255) - p[1]) * a) >> 8));
  p[2] = (uint8_t)(p[2] + ((((int)(c & 255) - p[2]) * a) >> 8));
}

inline void put(int x, int y, uint32_t c) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* p = fb + (y * W + x) * 3;
  p[0] = (uint8_t)(c >> 16);
  p[1] = (uint8_t)((c >> 8) & 255);
  p[2] = (uint8_t)(c & 255);
}

// a tapering line: coordinates and widths in Q8 LED, the side towards the upper left lit, the far side shaded
void thickLine(int x0, int y0, int x1, int y1, int w0, int w1, uint32_t body, uint32_t edge, uint32_t shade, int alpha) {
  const bool swp = iabs(y1 - y0) > iabs(x1 - x0);
  int u0 = swp ? y0 : x0, v0 = swp ? x0 : y0, u1 = swp ? y1 : x1, v1 = swp ? x1 : y1;
  if (u1 < u0) {
    int q = u0; u0 = u1; u1 = q;
    q = v0; v0 = v1; v1 = q;
    q = w0; w0 = w1; w1 = q;
  }
  const int du = u1 - u0, dv = v1 - v0;
  if (du <= 0) return;
  const int m = (iabs(dv) * 256) / du;
  const int fac = 256 + ((((m * m) >> 8) * 106) >> 8);
  for (int c = (u0 + 127) >> 8; c * 256 + 128 <= u1; c++) {
    const int tq = ((c * 256 + 128 - u0) * 65536) / du;
    const int vc = v0 + ((dv * tq) >> 16);
    const int hw = ((w0 + (((w1 - w0) * tq) >> 16)) * fac) >> 9;
    const int lo = vc - hw, hi = vc + hw;
    const int e1 = lo + (((hi - lo) * 85) >> 8), e2 = lo + (((hi - lo) * 185) >> 8);
    for (int r = lo >> 8; r * 256 < hi; r++) {
      const int top = r * 256 > lo ? r * 256 : lo;
      const int bot = r * 256 + 256 < hi ? r * 256 + 256 : hi;
      const int cov = ((bot - top) * alpha) >> 8;
      if (cov <= 0) continue;
      const int pc = r * 256 + 128;
      mix(swp ? r : c, swp ? c : r, pc < e1 ? edge : pc > e2 ? shade : body, cov);
    }
  }
}

// one planet's moons: handed out from the outside in as the knob rises
inline int moonsOf(int i, int nn) { return clampi((moonE + ((255 * i) / (nn - 1))) >> 8, 0, 3); }

// a 2 by 2 block in the orbit mask
inline void stamp(int px, int py, int v) {
  const int x0 = (px - 128) >> 8, y0 = (py - 128) >> 8;
  for (int dy = 0; dy < 2; dy++)
    for (int dx = 0; dx < 2; dx++) {
      const int x = x0 + dx, y = y0 + dy;
      if (x >= 0 && x < W && y >= 0 && y < H) mask[y * W + x] = (uint8_t)v;
    }
}

// the turned brass column from row y0 to row y1, collars and a swelling on a slim neck
void column(int y0, int y1) {
  const int len = (y1 - y0) * 256;
  if (len <= 0) return;
  for (int y = y0; y < y1; y++) {
    const int f = (((y * 256 + 128 - y0 * 256) * 256) / len);
    int s = 0;
    while (s < 9 && f > COL_F[s + 1]) s++;
    const int span = COL_F[s + 1] - COL_F[s];
    const int hw = COL_W[s] + (((COL_W[s + 1] - COL_W[s]) * (f - COL_F[s])) / span);
    const int lo = CXQ - hw, hi = CXQ + hw;
    const int e1 = lo + (((hi - lo) * 85) >> 8), e2 = lo + (((hi - lo) * 185) >> 8);
    for (int x = lo >> 8; x * 256 < hi; x++) {
      const int top = x * 256 > lo ? x * 256 : lo;
      const int bot = x * 256 + 256 < hi ? x * 256 + 256 : hi;
      const int pc = x * 256 + 128;
      mix(x, y, pc < e1 ? BRASS_HI : pc > e2 ? BRASS_LO : BRASS, bot - top);
    }
  }
}

// a soft ellipse of one colour, Q8 LED centre and radii; alpha = k (1 - e2), at most amax
void blob(int cxq, int cyq, int rxq, int ryq, uint32_t col, int amax, int k) {
  if (rxq < 64 || ryq < 32) return;
  const int ix = 4194304 / rxq, iy = 4194304 / ryq;
  for (int y = (cyq - ryq) >> 8; y <= (cyq + ryq) >> 8; y++)
    for (int x = (cxq - rxq) >> 8; x <= (cxq + rxq) >> 8; x++) {
      const int ex = ((x * 256 + 128 - cxq) * ix) >> 14, ey = ((y * 256 + 128 - cyq) * iy) >> 14;
      const int e2 = (ex * ex + ey * ey) >> 8;
      if (e2 >= 256) continue;
      const int al = ((256 - e2) * k) >> 8;
      mix(x, y, col, al > amax ? amax : al);
    }
}

// a glass ball: Q8 LED centre and radius, the light's direction on the screen (Q8), colour, ambient light
void jewel(int xq, int yq, int prq, int lx, int ly, uint32_t col, int amb) {
  if (prq < 128) return;
  const int pr2 = prq * prq;
  const int inv = 1073741824 / pr2, invr = 4194304 / prq;
  const int lim = (pr2 * 19) / 10;
  const int hx = (lx * 115) >> 8, hy = (ly * 115) >> 8;
  const int cr = (int)(col >> 16), cg = (int)((col >> 8) & 255), cb = (int)(col & 255);
  for (int y = (yq - prq - 256) >> 8; y <= (yq + prq + 256) >> 8; y++)
    for (int x = (xq - prq - 256) >> 8; x <= (xq + prq + 256) >> 8; x++) {
      const int dxq = x * 256 + 128 - xq, dyq = y * 256 + 128 - yq;
      const int d2 = dxq * dxq + dyq * dyq;
      if (d2 > lim) continue;
      const int rho2 = (d2 * inv) >> 22;
      const int rho = SQ[rho2 > 512 ? 512 : rho2];
      int cov = 128 + (((256 - rho) * prq) >> 8);
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      const int w = SQ[256 - (rho2 > 256 ? 256 : rho2)];
      const int u = (dxq * invr) >> 14, v = (dyq * invr) >> 14;
      const int dif = clampi((u * lx + v * ly + w * 120) >> 8, 0, 256);
      const int li = amb + (((256 - amb) * dif) >> 8);
      int r = (cr * li) >> 8, g = (cg * li) >> 8, b = (cb * li) >> 8;
      const int sx = u - hx, sy = v - hy;
      int sp = 256 - (((sx * sx + sy * sy) >> 8) * 7);
      if (amb < 64 && sp > 0) {
        sp = (sp * sp) >> 8;
        r += ((255 - r) * sp) >> 8;
        g += ((255 - g) * sp) >> 8;
        b += ((255 - b) * sp) >> 8;
      }
      mix(x, y, ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b, cov);
    }
}

// the angle of (x, y) from the x axis, anticlockwise with y up, in 1/1024 turn
inline int atan10(int x, int y) {
  const int ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  const int a = ay <= ax ? AT[(ay << 8) / ax] : 256 - AT[(ax << 8) / ay];
  if (y >= 0) return x >= 0 ? a : 512 - a;
  return x < 0 ? 512 + a : (1024 - a) & 1023;
}

// a brass gear: centre in half LED, tooth count, the tooth phase (turns of one tooth, 32 bit) and the spokes' angle
void gear(int cx2, int cy2, int N, uint32_t T, int theta) {
  const int rb = RB2[N], ro = rb + 2, ri = rb - 4;
  const int ro2 = ro * ro, rb2 = rb * rb, ri2 = ri * ri;
  for (int y = (cy2 - ro) >> 1; y <= (cy2 + ro) >> 1; y++)
    for (int x = (cx2 - ro) >> 1; x <= (cx2 + ro) >> 1; x++) {
      const int dx = 2 * x + 1 - cx2, dy = 2 * y + 1 - cy2;
      const int d4 = dx * dx + dy * dy;
      if (d4 > ro2) continue;
      const int lit = dx + dy;
      if (d4 > rb2) {
        const uint32_t u = ((uint32_t)atan10(dx, -dy) << 22) * (uint32_t)N - T;
        if (u >= 2147483648u) continue;
        put(x, y, lit < -(rb >> 1) ? 0xffd678u : lit > (rb >> 1) ? 0x8a6122u : 0xd4a43eu);
      } else if (d4 >= ri2) {
        put(x, y, lit < -(rb >> 1) ? 0xf0c35au : lit > (rb >> 1) ? 0x8a6122u : 0xc69436u);
      } else {
        put(x, y, 0x241a10u);
      }
    }
  const int cxq = cx2 * 128, cyq = cy2 * 128;
  if (rb >= 9) {
    const int re = (rb - 3) * 128;
    for (int k = 0; k < 4; k++) {
      const int a = (theta + k * 256) & 1023;
      thickLine(cxq, cyq, cxq + ((re * SIN[(a + 256) & 1023]) >> 14), cyq - ((re * SIN[a]) >> 14), 512, 512, BRASS, BRASS_HI, BRASS_LO, 256);
    }
  }
  for (int y = (cy2 - 6) >> 1; y <= (cy2 + 6) >> 1; y++)
    for (int x = (cx2 - 6) >> 1; x <= (cx2 + 6) >> 1; x++) {
      const int dx = 2 * x + 1 - cx2, dy = 2 * y + 1 - cy2;
      const int d4 = dx * dx + dy * dy;
      if (d4 <= 2) put(x, y, 0x3a2a12u);
      else if (d4 <= 20) put(x, y, dx + dy < 0 ? 0xf6cf70u : 0xc99a3au);
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) advance(0);
  const int alpha = alphaT;
  const int ca = SIN[(alpha + 256) & 1023], sa = SIN[alpha];  // Q14
  const int YS = YC * 256 - ((HUBH * 256 * sa) >> 14);         // the arms' height, as a row, Q8
  const int lift = YC * 256 - YS;

  // ground and the warm light of the sun on the wall
  {
    const int cy2 = YS >> 7;
    for (int y = 0; y < H; y++) {
      const int dy = 2 * y + 1 - cy2, dy2 = dy * dy;
      const int gr = GROUND[y * 3], gg = GROUND[y * 3 + 1], gb = GROUND[y * 3 + 2];
      for (int x = 0; x < W; x++) {
        const int dx = 2 * x - 63;
        const int i = (dx * dx + dy2) >> 3;
        const int h = i < 1152 ? HALO[i] : 0;
        uint8_t* o = fb + (y * W + x) * 3;
        o[0] = (uint8_t)(gr + ((66 * h) >> 8));
        o[1] = (uint8_t)(gg + ((42 * h) >> 8));
        o[2] = (uint8_t)(gb + ((16 * h) >> 8));
      }
    }
  }

  // the drive column under the table, down to the first gear
  const int bq = (RT * 256 * ca) >> 14;
  const int th = (5 * sa) >> 14;
  column(YC + (bq >> 8) + th - 2, (CYG2 >> 1) - 5);

  // the table: a side, then the top
  {
    const int yA = (YC * 256 - bq) >> 8;
    const int yB = ((YC * 256 + bq) >> 8) + th + 1;
    for (int y = yA < 0 ? 0 : yA; y <= (yB > H - 1 ? H - 1 : yB); y++) {
      const int pc = y * 256 + 128;
      // the side: the ellipse as it stands th lower
      const int dS = pc - (YC + th) * 256;
      const int aS = dS < 0 ? -dS : dS;
      if (th > 0 && aS < bq) {
        const int u = (aS * 256) / bq;
        const int hw = (RT * 256 * SQ[256 - ((u * u) >> 8)]) >> 8;
        for (int x = (CXQ - hw + 127) >> 8; x <= (CXQ + hw - 128) >> 8; x++) put(x, y, y * 256 + 128 > (YC + th) * 256 - 512 ? 0x5a3f16u : 0x7a5620u);
      }
      const int dT = pc - YC * 256;
      const int aT = dT < 0 ? -dT : dT;
      if (aT >= bq) continue;
      const int u = (aT * 256) / bq;
      const int hw = (RT * 256 * SQ[256 - ((u * u) >> 8)]) >> 8;
      const int ypl = (dT < 0 ? -u : u) * RT;
      const int yp2 = ypl * ypl;
      for (int x = (CXQ - hw + 127) >> 8; x <= (CXQ + hw - 128) >> 8; x++) {
        const int dxq = x * 256 + 128 - CXQ;
        const int idx = (dxq * dxq + yp2) >> 17;
        const int k = (idx > 450 ? 450 : idx) * 3;
        int r = SURF[k], g = SURF[k + 1], b = SURF[k + 2];
        if (idx > 392) {
          const int bst = ((dT < 0 ? -u : u) * 46) >> 8;
          r = clampi(r + bst, 0, 255);
          g = clampi(g + bst, 0, 255);
          b = clampi(b + bst, 0, 255);
        }
        put(x, y, ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b);
      }
    }
  }

  // the orbits, faint bands, drawn into a mask and laid over the table afterwards
  for (int i = 0; i < W * H; i++) mask[i] = 0;
  for (int i = 0; i < 8; i++) {
    if (dcur[i] < 256) continue;
    const int r = rcur[i];
    const int stride = clampi(37556 / r, 1, 64);
    for (int q = 0; q < 1024; q += stride) stamp(CXQ + ((r * SIN[(q + 256) & 1023]) >> 14), YS - ((((r * SIN[q]) >> 14) * ca) >> 14), i + 1);
  }

  // the shadows the planets throw on the table, and the stem and its foot
  for (int i = 0; i < 8; i++) {
    if (dcur[i] < 512) continue;
    const int a = (int)(ph[i] >> 22);
    const int px = CXQ + ((rcur[i] * SIN[(a + 256) & 1023]) >> 14);
    const int py = YS - ((((rcur[i] * SIN[a]) >> 14) * ca) >> 14) + lift;
    const int rx = (dcur[i] * 5) >> 3;
    blob(px, py, rx, (rx * ca) >> 14, 0x02080cu, 150, 256);
  }
  blob(CXQ, YC * 256, 1400, (1400 * ca) >> 14, 0x8a6122u, 256, 1280);
  thickLine(CXQ, YS, CXQ, YC * 256, 640, 640, BRASS, BRASS_HI, BRASS_LO, 256);

  // the orbit bands over the table
  {
    const int rb = ((RMAX * ca) >> 14) + 4;
    const int y0 = (YS >> 8) - rb, y1 = (YS >> 8) + rb;
    for (int y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++)
      for (int x = 2; x < 62; x++) {
        const int m = mask[y * W + x];
        if (m == 0) continue;
        const int fade = dcur[m - 1] >> 2;
        mix(x, y, 0xa6dcd2u, ((fade > 256 ? 256 : fade) * 50) >> 8);
      }
  }

  // the sun's corona
  {
    const int fl = (SIN[sunA >> 22] + SIN[sunB >> 22]) >> 1;
    const int gain = 256 + (fl >> 6);
    const int sx = CXQ, sy = YS;
    for (int y = (sy - 3072) >> 8; y <= (sy + 3072) >> 8; y++)
      for (int x = (sx - 3072) >> 8; x <= (sx + 3072) >> 8; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int dxq = x * 256 + 128 - sx, dyq = y * 256 + 128 - sy;
        const int i = (dxq * dxq + dyq * dyq) >> 13;
        if (i >= 1152) continue;
        const int c = (CORONA[i] * gain) >> 8;
        uint8_t* o = fb + (y * W + x) * 3;
        o[0] = (uint8_t)clampi(o[0] + ((255 * c) >> 8), 0, 255);
        o[1] = (uint8_t)clampi(o[1] + ((150 * c) >> 8), 0, 255);
        o[2] = (uint8_t)clampi(o[2] + ((50 * c) >> 8), 0, 255);
      }
  }

  // the planets and the sun, back to front
  int px[8] = {0, 0, 0, 0, 0, 0, 0, 0}, py[8] = {0, 0, 0, 0, 0, 0, 0, 0};
  int cnt = 0;
  for (int i = 0; i < 8; i++) {
    if (dcur[i] < 256) continue;
    const int a = (int)(ph[i] >> 22);
    px[i] = CXQ + ((rcur[i] * SIN[(a + 256) & 1023]) >> 14);
    py[i] = YS - ((((rcur[i] * SIN[a]) >> 14) * ca) >> 14);
    const int k = -SIN[a];
    int j = cnt++;
    while (j > 0 && key[j - 1] > k) {
      key[j] = key[j - 1];
      order[j] = order[j - 1];
      j--;
    }
    key[j] = k;
    order[j] = i;
  }
  {
    int j = cnt++;
    while (j > 0 && key[j - 1] > 0) {
      key[j] = key[j - 1];
      order[j] = order[j - 1];
      j--;
    }
    key[j] = 0;
    order[j] = 8;
  }
  const int fl = (SIN[sunA >> 22] + SIN[sunB >> 22]) >> 1;
  for (int o = 0; o < cnt; o++) {
    const int i = order[o];
    if (i == 8) {
      const int rq = 1330 + (fl >> 9);
      const int pr2 = rq * rq, inv = 1073741824 / pr2;
      const int lim = (pr2 * 19) / 10;
      for (int y = (YS - rq - 256) >> 8; y <= (YS + rq + 256) >> 8; y++)
        for (int x = (CXQ - rq - 256) >> 8; x <= (CXQ + rq + 256) >> 8; x++) {
          const int dxq = x * 256 + 128 - CXQ, dyq = y * 256 + 128 - YS;
          const int d2 = dxq * dxq + dyq * dyq;
          if (d2 > lim) continue;
          const int rho2 = (d2 * inv) >> 22;
          const int rho = SQ[rho2 > 512 ? 512 : rho2];
          const int cov = clampi(128 + (((256 - rho) * rq) >> 8), 0, 256);
          const int k = (rho2 > 256 ? 256 : rho2) * 3;
          mix(x, y, ((uint32_t)SUNCOL[k] << 16) | ((uint32_t)SUNCOL[k + 1] << 8) | (uint32_t)SUNCOL[k + 2], cov);
        }
      continue;
    }
    const int a = (int)(ph[i] >> 22);
    const int cs = SIN[(a + 256) & 1023], sn = SIN[a];
    const int X = px[i], Y = py[i];
    thickLine(CXQ, YS, X, Y, 819, 563, BRASS, BRASS_HI, BRASS_LO, 256);
    const int lx = -(cs >> 6), ly = ((sn * ca) >> 14) >> 6;
    // the moons: a brass ring round the planet with the beads on it, as many as the knob says; the far half of the ring and the beads on it first
    const int mn = moonsOf(i, n);
    const int rho = (dcur[i] >> 1) + 700 + (mn > 0 ? mn - 1 : 0) * 450;
    const int m0 = (int)(mph[i] >> 22);
    const int stride = clampi(37556 / rho, 1, 64);
    for (int pass = 0; pass < 2; pass++) {
      if (mn > 0)
        for (int q = pass == 0 ? 0 : 512; q < (pass == 0 ? 512 : 1024); q += stride) {
          const int qa = q & 1023;
          const int ax = X + ((rho * SIN[(qa + 256) & 1023]) >> 14), ay = Y - ((((rho * SIN[qa]) >> 14) * ca) >> 14);
          const int x0 = (ax - 128) >> 8, y0 = (ay - 128) >> 8;
          put(x0, y0, RING);
          put(x0 + 1, y0, RING);
          put(x0, y0 + 1, RING);
          put(x0 + 1, y0 + 1, RING);
        }
      for (int k = 0; k < mn; k++) {
        const int ma = (m0 + ((k * 1024) / mn)) & 1023;
        if ((SIN[ma] > 0) != (pass == 0)) continue;
        jewel(X + ((rho * SIN[(ma + 256) & 1023]) >> 14), Y - ((((rho * SIN[ma]) >> 14) * ca) >> 14), MOONR, lx, ly, 0xfff0ccu, 120);
      }
      if (pass == 0) jewel(X, Y, dcur[i] >> 1, lx, ly, JEWEL[i], 40);
    }
  }

  // the glints between planets in line
  for (int i = 0; i + 1 < n; i++) {
    if (dcur[i] < 512 || dcur[i + 1] < 512) continue;
    const int d = (int32_t)(ph[i] - ph[i + 1]) >> 16;
    const int ad = d < 0 ? -d : d;
    if (ad >= THR) continue;
    int w = 256 - ((ad * 256) / THR);
    w = (w * w) >> 8;
    const int am = ((int)(ph[i] >> 22) - (d >> 7)) & 1023;
    const int cs = SIN[(am + 256) & 1023], sn = SIN[am];
    const int rm = (rcur[i] + rcur[i + 1]) >> 1;
    const int mx = CXQ + ((rm * cs) >> 14);
    const int my = YS - ((((rm * sn) >> 14) * ca) >> 14);
    const int hl = 768 + ((w * 900) >> 8);
    const int ux = (hl * cs) >> 14;
    const int uy = (((hl * sn) >> 14) * ca) >> 14;
    thickLine(mx - ux, my + uy, mx + ux, my - uy, 640, 640, GLINT_HI, 0xffffffu, GLINT_HI, w);
    // and a shorter flare across it
    const int vx = (hl * sn) >> 15;
    const int vy = (hl * cs) >> 15;
    thickLine(mx - vx, my - vy, mx + vx, my + vy, 512, 512, GLINT_HI, 0xffffffu, GLINT_HI, w);
  }

  // the gear train under the table: the middle gear turns with the innermost planet
  {
    const int rA = RB2[nA], rB = RB2[nB], rC = RB2[nC];
    const uint32_t tA = ph[0] * (uint32_t)nA;
    const uint32_t tB = phB * (uint32_t)nB;
    const uint32_t tC = phC * (uint32_t)nC;
    gear(64 - (rA + rB + 2), CYG2, nB, tB, (int)(phB >> 22));
    gear(64 + (rA + rC + 2), CYG2, nC, tC, (int)(phC >> 22));
    gear(64, CYG2, nA, tA, (int)(ph[0] >> 22));
  }

  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* o = fb + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}
}  // namespace Orrery
