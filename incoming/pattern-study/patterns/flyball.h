// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flyball
// Author:  patternflow-lab
// Lineage: the fly-ball governor (James Watt, 1788, on a design by Matthew Boulton; year from memory); the hunting of governors analysed by James Clerk Maxwell, On Governors, 1868; the loop model, the linkage and the drawing original, pattern round 344
// Twin:    incoming/pattern-study/patterns/flyball.js (the JavaScript is the source of truth)
//
// The device's copy of Flyball, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The governor is a loop of integers in Q20 stepped 100 times a second,
// one or two steps a frame: the balls as a second order lag, a delay line and
// slack for the collar's signal, the valve, the steam chest fed through two
// sines of the fire's draught, and the engine, each a few multiplies. Each load
// event draws one or two 32-bit numbers. The first update runs the loop 40 s
// ahead, 4000 steps, so the chart already holds a load step. A frame is a 64 by
// 128 picture laid in a 24 KB buffer from PFMem: a few rows of background, then
// about forty round bars, spheres and rings, each a loop over its own box with
// a multiply pair a LED (two divides more for a sphere's normal) and one divide
// on its soft edge, the furnace's light as a 34 row table scaled by one number,
// and the chart's 60 columns read from a 512 entry history. setup() builds a
// 1024-step sine and a sphere profile out of integers, a 1025-entry arm table,
// seven 32-step material ramps and the furnace table, about 10 KB in all. No
// libm call runs in setup() or after it, nothing is allocated after it, and
// the clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Flyball {
const char* NAME = "Flyball";
const char* const KNOB_LABELS[4] = {"Droop", "Lag", "Load", "Heft"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t ONE = 1048576;       // Q20
constexpr int32_t STEP_US = 10000;     // the loop runs at 100 steps a second

// the loop, Q20
constexpr int32_t C0 = 650117;         // cos of the arm angle when the engine runs at its setpoint
constexpr int32_t GA = 2516582;        // how far the arms' equilibrium moves a unit of speed
constexpr int32_t CMIN = 271391;       // arm stops: 75 degrees out
constexpr int32_t CMAX = 1025662;      // and 12 degrees
constexpr int32_t KE = 6291;           // engine: 0.6 a second a step
constexpr int32_t FRIC = 209715;
constexpr int32_t LOAD0 = 314573;
constexpr int32_t ALPHA = 83886;       // steam chest, 0.12 s
constexpr int32_t QRATE = 16777;       // belt on or off in 0.6 s
constexpr int32_t HALF = 524288;
constexpr int32_t WMIN = 52429;
constexpr int32_t WMAX = 2097152;
constexpr int32_t KVNUM = 671088640;   // 2.5 * 256 * ONE: lever gain by droop
constexpr int32_t RHONUM = 109227;     // lever arm ratio by droop, Q8 * 256

// geometry, Q4 LED
constexpr int HX = 520;
constexpr int HY = 112;
constexpr int LA = 384;                // arm
constexpr int MM = 192;                // link attach
constexpr int CQ = 384;                // collar travel for a unit of c
constexpr int TILT = 77;
constexpr int YF = 478;                // lever level at the setpoint
constexpr int XP = 472;                // lever, hanger end
constexpr int XE = 144;                // lever, valve end
constexpr int VCX = 144;
constexpr int VCY = 736;
constexpr int FCX = 520;
constexpr int FCY = 1120;
constexpr int NMAT = 7;

// knobs, opening where the Lab opens them
float droop = 2.4f;
float lag = 2.0f;
float load = 3.0f;
float heft = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
int16_t SQ1[1025];     // sin of the arm angle in Q14 by cos in Q10
uint16_t SQT[257];     // the z of a unit sphere's normal, Q8, by (x^2 + y^2) >> 8 in Q8
uint8_t PROF[33];      // shading across a round bar
uint8_t RAMP[NMAT * 96];
uint8_t BGROW[90 * 3];
uint8_t GL[34 * 64];   // the furnace's light on rows 56 to 89

// the loop's state
bool ready = false, first = true;
int32_t acc = 0, cnt = 0;
int32_t w = ONE, c = C0, cv = 0, bk = 0, yr = 0, s = HALF, v = HALF, q = ONE;
int nt = 1, head = 0, ch = 0;
int32_t tl = 0;
int32_t dline[64];
int16_t chart[512];
uint32_t phi = 0, fw = 0, bp = 0, stm = 0, g1 = 0x1234567u, g2 = 0x7654321u, p1 = 0, p2 = 0;
int32_t sup = ONE;
int32_t kvg = 0, rho = 0, wa2 = 0, za = 0, dL = 0, sl = 0;
int nd = 0, belt = 2, slot = 0, h256 = 0;
uint8_t* fb = nullptr;  // the frame being built, 64 by 128 by 3, from PFMem
int cr = 0, cg = 0, cb = 0;

inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }
inline int32_t mulq(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * (int64_t)b) >> 20); }
inline int fdiv(int a, int b) {
  int d = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) d--;
  return d;
}

int isqrt(int n) {
  int r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

void event() {
  if (first) {
    first = false;
    nt = 2;
  } else if (nt == 1) {
    nt = (esp_random() >> 31) ? 2 : 0;
  } else {
    nt = 1;
  }
  tl += 6000000 + (int32_t)(esp_random() >> 16) * 290;
}

void step() {
  tl -= STEP_US;
  if (tl <= 0) event();
  const int32_t dq = nt * ONE - q;
  q += dq > QRATE ? QRATE : dq < -QRATE ? -QRATE : dq;
  const int32_t ld = LOAD0 + mulq(q - ONE, dL);

  // the balls: a second order lag toward where this speed would hold them
  int32_t ceq = C0 - mulq(GA, w - ONE);
  ceq = ceq < CMIN ? CMIN : ceq > CMAX ? CMAX : ceq;
  cv += mulq(wa2, ceq - c) - mulq(za, cv);
  c += cv;
  if (c < CMIN) {
    c = CMIN;
    if (cv < 0) cv = 0;
  } else if (c > CMAX) {
    c = CMAX;
    if (cv > 0) cv = 0;
  }

  // the linkage: a delay line, then slack
  dline[head] = c;
  const int32_t cd = dline[(head - nd) & 63];
  head = (head + 1) & 63;
  const int32_t e = cd - C0, hs = sl >> 1;
  if (e - bk > hs) bk = e - hs;
  else if (bk - e > hs) bk = e + hs;
  yr = mulq(bk, kvg);
  if (yr > HALF) yr = HALF;
  else if (yr < -HALF) yr = -HALF;
  // the valve eases into its stops: 1.5 x - 2 x^3
  v = HALF + mulq(1572864, yr) - 2 * mulq(mulq(yr, yr), yr);

  // the fire's draught swells and falls on two clocks of 37.0 and 23.3 s
  p1 += 1160000u;
  p2 += 1843000u;
  sup = ONE + 6 * SIN[p1 >> 22] + 3 * SIN[p2 >> 22];
  // steam chest, then the engine
  s += mulq(mulq(v, sup) - s, ALPHA);
  w += mulq(s - ld - mulq(FRIC, w), KE);
  w = w < WMIN ? WMIN : w > WMAX ? WMAX : w;

  const int32_t w16 = w >> 4;
  phi += (uint32_t)(w16 * 295);
  fw += (uint32_t)(w16 * 406);
  bp += (uint32_t)(w16 * 450);
  stm += (uint32_t)((s >> 4) * 1474);
  g1 += 33036000u;
  g2 += 60500000u;
  if (++cnt == 5) {
    cnt = 0;
    ch = (ch + 1) & 511;
    chart[ch] = (int16_t)(w >> 8);
  }
}

void setup() {
  // sine in Q14: a parabola lifted by the 0.225 correction, integers only
  for (int i = 0; i < 1024; i++) {
    const int h = i & 511, t = (h * (512 - h)) >> 2;
    const int y = t + ((((t * (t - 16384)) >> 14) * 3686) >> 14);
    SIN[i] = (int16_t)(i < 512 ? y : -y);
  }
  for (int i = 0; i <= 1024; i++) SQ1[i] = (int16_t)isqrt(((1 << 20) - i * i) * 256);
  for (int i = 0; i <= 256; i++) SQT[i] = (uint16_t)isqrt((256 - i) << 8);
  for (int u = 0; u <= 32; u++) PROF[u] = (uint8_t)(u < 10 ? 8 + u * 2 : 28 - (((u - 10) * 18) / 22));
  static const int MATS[NMAT][9] = {
    {20, 26, 36, 72, 86, 104, 170, 188, 206},    // 0 gunmetal
    {34, 42, 54, 128, 144, 162, 226, 236, 248},  // 1 steel
    {64, 24, 10, 196, 96, 44, 255, 188, 116},    // 2 copper
    {76, 52, 10, 212, 162, 42, 255, 234, 140},   // 3 brass
    {44, 3, 10, 204, 24, 32, 255, 160, 140},     // 4 red enamel
    {4, 26, 34, 14, 96, 104, 120, 214, 206},     // 5 green-blue enamel
    {30, 18, 10, 118, 76, 42, 214, 168, 104},    // 6 leather
  };
  for (int m = 0; m < NMAT; m++)
    for (int i = 0; i < 32; i++)
      for (int k = 0; k < 3; k++) {
        const int d = MATS[m][k], mid = MATS[m][3 + k], l = MATS[m][6 + k];
        RAMP[(m * 32 + i) * 3 + k] = (uint8_t)(i <= 16 ? d + (((mid - d) * i) / 16) : mid + (((l - mid) * (i - 16)) / 15));
      }
  for (int y = 0; y < 90; y++) {
    BGROW[y * 3] = (uint8_t)(9 + ((y * 4) / 89));
    BGROW[y * 3 + 1] = (uint8_t)(11 - ((y * 2) / 89));
    BGROW[y * 3 + 2] = (uint8_t)(20 - ((y * 6) / 89));
  }
  for (int y = 56; y < 90; y++)
    for (int x = 0; x < 64; x++) {
      const int dx = x - 6, dy = y - 102;
      int a = 255 - ((isqrt(dx * dx + dy * dy) * 255) / 62);
      a = a < 0 ? 0 : a;
      int b = (y - 66) * 7;
      b = b < 0 ? 0 : b;
      GL[(y - 56) * 64 + x] = (uint8_t)(a > b ? a : b);
    }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  ready = false;
  first = true;
  acc = 0;
  cnt = 0;
  w = ONE; c = C0; cv = 0; bk = 0; yr = 0; s = HALF; v = HALF; q = ONE;
  nt = 1; head = 0; ch = 0; tl = 0;
  for (int i = 0; i < 64; i++) dline[i] = C0;
  for (int i = 0; i < 512; i++) chart[i] = 4096;
  phi = 0; fw = 0; bp = 0; stm = 0; g1 = 0x1234567u; g2 = 0x7654321u; p1 = 0; p2 = 0; sup = ONE;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &droop, 2.4f, 8.0f, 5.6f / 48.0f);
  PFParams::apply(input, 1, &lag, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &load, 3.0f, 7.0f, 4.0f / 48.0f);
  PFParams::apply(input, 3, &heft, 0.0f, 1.0f, 1.0f / 48.0f);
  const int d256 = PFMath::ifloor((droop < 2.4f ? 2.4f : droop > 8.0f ? 8.0f : droop) * 256.0f);
  const int l256 = PFMath::ifloor((lag < 0.0f ? 0.0f : lag > 4.0f ? 4.0f : lag) * 256.0f);
  const int k256 = PFMath::ifloor((load < 3.0f ? 3.0f : load > 7.0f ? 7.0f : load) * 256.0f);
  h256 = PFMath::ifloor((heft < 0.0f ? 0.0f : heft > 1.0f ? 1.0f : heft) * 256.0f);
  kvg = KVNUM / d256;
  rho = RHONUM / d256;
  nd = (l256 * 14) >> 8;
  sl = l256 * 102;
  slot = 48 + ((l256 * 48) >> 8);
  const int wa = 1280 - ((717 * h256) >> 8);
  wa2 = (wa * wa * 105) >> 16;
  za = wa * 29;
  dL = (k256 * 31457) >> 8;
  belt = (k256 + 128) >> 8;

  if (!ready) {
    ready = true;
    tl = 30000000 + (int32_t)(esp_random() >> 16) * 92;
    p1 = esp_random();
    p2 = esp_random();
    for (int i = 0; i < 4000; i++) step();
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 250000) us = 250000;
  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

// ---- drawing ---------------------------------------------------------------
inline void setc(int mat, int idx, int dim) {
  const int i = (mat * 32 + idx) * 3;
  cr = (RAMP[i] * dim) >> 8;
  cg = (RAMP[i + 1] * dim) >> 8;
  cb = (RAMP[i + 2] * dim) >> 8;
}

inline void put(int x, int y, int r, int g, int b) {
  const int i = (y * W + x) * 3;
  fb[i] = (uint8_t)r;
  fb[i + 1] = (uint8_t)g;
  fb[i + 2] = (uint8_t)b;
}

// lay the current colour over a pixel, cov 0..256
inline void lay(int x, int y, int cov) {
  const int i = (y * W + x) * 3;
  fb[i] = (uint8_t)(fb[i] + (((cr - fb[i]) * cov) >> 8));
  fb[i + 1] = (uint8_t)(fb[i + 1] + (((cg - fb[i + 1]) * cov) >> 8));
  fb[i + 2] = (uint8_t)(fb[i + 2] + (((cb - fb[i + 2]) * cov) >> 8));
}

// a round bar from (x0, y0) to (x1, y1), radius rad, all Q4 LED
void capsule(int x0, int y0, int x1, int y1, int rad, int mat, int dim) {
  const int dx = x1 - x0, dy = y1 - y0;
  const int len = isqrt(dx * dx + dy * dy);
  int ux = 16384, uy = 0;
  if (len > 0) {
    ux = (dx * 16384) / len;
    uy = (dy * 16384) / len;
  }
  const bool flip = uy < ux;
  const int rO = rad + 8, rI = rad > 8 ? rad - 8 : 0;
  const int rO2 = rO * rO, rI2 = rI * rI, span = rO2 - rI2;
  const int tmul = 65536 / rad;
  const int xa = imax(0, (imin(x0, x1) - rO) >> 4), xb = imin(W - 1, (imax(x0, x1) + rO) >> 4);
  const int ya = imax(0, (imin(y0, y1) - rO) >> 4), yb = imin(H - 1, (imax(y0, y1) + rO) >> 4);
  for (int py = ya; py <= yb; py++) {
    const int ay = (py << 4) + 8 - y0;
    for (int px = xa; px <= xb; px++) {
      const int ax = (px << 4) + 8 - x0;
      const int along = (ax * ux + ay * uy) >> 14;
      int perp = (ay * ux - ax * uy) >> 14;
      const int da = along < 0 ? -along : along > len ? along - len : 0;
      const int d2 = perp * perp + da * da;
      if (d2 >= rO2) continue;
      const int cov = d2 <= rI2 ? 256 : ((rO2 - d2) * 256) / span;
      if (flip) perp = -perp;
      int u = ((rad - perp) * tmul) >> 12;
      u = u < 0 ? 0 : u > 32 ? 32 : u;
      setc(mat, PROF[u], dim);
      lay(px, py, cov);
    }
  }
}

// a shaded sphere, light from the upper left
void ball(int cx, int cy, int rad, int mat, int dim) {
  const int rO = rad + 8, rI = rad > 8 ? rad - 8 : 0;
  const int rO2 = rO * rO, rI2 = rI * rI, span = rO2 - rI2;
  const int xa = imax(0, (cx - rO) >> 4), xb = imin(W - 1, (cx + rO) >> 4);
  const int ya = imax(0, (cy - rO) >> 4), yb = imin(H - 1, (cy + rO) >> 4);
  for (int py = ya; py <= yb; py++) {
    const int dy = (py << 4) + 8 - cy;
    for (int px = xa; px <= xb; px++) {
      const int dx = (px << 4) + 8 - cx;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= rO2) continue;
      const int cov = d2 <= rI2 ? 256 : ((rO2 - d2) * 256) / span;
      const int nx = (dx * 256) / rad, ny = (dy * 256) / rad;
      int sq = (nx * nx + ny * ny) >> 8;
      sq = sq > 256 ? 256 : sq;
      const int vv = (nx * -115 + ny * -141 + SQT[sq] * 179) >> 8;
      int idx = ((vv + 77) * 95) >> 10;
      idx = idx < 0 ? 0 : idx > 31 ? 31 : idx;
      setc(mat, idx, dim);
      lay(px, py, cov);
    }
  }
}

// a ring between rIn and rOut; half 1 keeps the left of the centre, 2 the right; alpha 0..256
void ring(int cx, int cy, int rOut, int rIn, int mat, int half, int alpha) {
  const int oO = rOut + 8, oI = rOut - 8, iO = rIn + 8, iI = rIn > 8 ? rIn - 8 : 0;
  const int oO2 = oO * oO, oI2 = oI * oI, iO2 = iO * iO, iI2 = iI * iI;
  const int xa = imax(0, (cx - oO) >> 4), xb = imin(W - 1, (cx + oO) >> 4);
  const int ya = imax(0, (cy - oO) >> 4), yb = imin(H - 1, (cy + oO) >> 4);
  for (int py = ya; py <= yb; py++) {
    const int dy = (py << 4) + 8 - cy;
    for (int px = xa; px <= xb; px++) {
      const int dx = (px << 4) + 8 - cx;
      if (half == 1 && dx > 0) continue;
      if (half == 2 && dx < 0) continue;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= oO2 || d2 <= iI2) continue;
      int cov = d2 <= oI2 ? 256 : ((oO2 - d2) * 256) / (oO2 - oI2);
      if (d2 < iO2) {
        const int hh = ((d2 - iI2) * 256) / (iO2 - iI2);
        cov = cov < hh ? cov : hh;
      }
      cov = (cov * alpha) >> 8;
      int idx = 16 + (-(3 * dx + 4 * dy) * 12) / (5 * rOut);
      idx = idx < 3 ? 3 : idx > 29 ? 29 : idx;
      setc(mat, idx, 256);
      lay(px, py, cov);
    }
  }
}

// a flat disc
void disc(int cx, int cy, int rad, int r, int g, int b) {
  const int rO = rad + 8, rI = rad > 8 ? rad - 8 : 0;
  const int rO2 = rO * rO, rI2 = rI * rI, span = rO2 - rI2;
  const int xa = imax(0, (cx - rO) >> 4), xb = imin(W - 1, (cx + rO) >> 4);
  const int ya = imax(0, (cy - rO) >> 4), yb = imin(H - 1, (cy + rO) >> 4);
  cr = r; cg = g; cb = b;
  for (int py = ya; py <= yb; py++) {
    const int dy = (py << 4) + 8 - cy;
    for (int px = xa; px <= xb; px++) {
      const int dx = (px << 4) + 8 - cx;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= rO2) continue;
      lay(px, py, d2 <= rI2 ? 256 : ((rO2 - d2) * 256) / span);
    }
  }
}

// a rectangle of whole LEDs shaded across its short side (across 0: by rows, 1: by columns)
void slab(int x0, int y0, int x1, int y1, int mat, int across, int dim) {
  const int n = across ? x1 - x0 + 1 : y1 - y0 + 1;
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) {
      const int k = across ? x - x0 : y - y0;
      setc(mat, PROF[((k * 2 + 1) * 16) / n], dim);
      put(x, y, cr, cg, cb);
    }
}

// the belts thrown on the flywheel: one from each side, as wide as the load's step
void drawBelts() {
  const int t = belt;
  const int bpl = (int)(bp >> 28);
  for (int k = 0; k < 2; k++) {
    int e = k == 0 ? q : q - ONE;
    e = e < 0 ? 0 : e > ONE ? ONE : e;
    if (e == 0) continue;
    const int reach = (e * 31) >> 20;
    const int x0 = k == 0 ? 63 - reach : 0, x1 = k == 0 ? 63 : reach;
    for (int run = 0; run < 2; run++) {
      const int y0 = run == 0 ? 58 - t : 82;
      for (int y = y0; y < y0 + t; y++) {
        const int u = run == 0 ? y - y0 : t - 1 - (y - y0);
        const int dir = ((k == 0) == (run == 0)) ? -1 : 1;
        for (int x = x0; x <= x1; x++) {
          setc(6, ((x + dir * bpl) & 7) < 3 ? 27 : 12 + (u * 8) / t, 256);
          put(x, y, cr, cg, cb);
        }
      }
    }
    const int aa = e <= 838861 ? 0 : imin(256, ((e - 838861) * 5) >> 12);
    if (aa > 0) ring(FCX, FCY, (12 + t) * 16, 192, 6, k == 0 ? 1 : 2, aa);
  }
}

void drawFlywheel() {
  ring(FCX, FCY, 192, 150, 5, 0, 256);
  const int a = (int)(fw >> 22);
  for (int k = 0; k < 6; k++) {
    const int i = (a + k * 171) & 1023;
    const int sx = SIN[(i + 256) & 1023], sy = SIN[i];
    capsule(FCX + ((52 * sx) >> 14), FCY + ((52 * sy) >> 14), FCX + ((150 * sx) >> 14), FCY + ((150 * sy) >> 14), 18, 5, 256);
  }
  ball(FCX, FCY, 46, 3, 256);
  const int i = (a + 85) & 1023;
  ball(FCX + ((104 * SIN[(i + 256) & 1023]) >> 14), FCY + ((104 * SIN[i]) >> 14), 30, 3, 256);
}

void drawChart() {
  for (int y = 90; y < 128; y++)
    for (int x = 0; x < W; x++) put(x, y, 28, 34, 44);
  for (int y = 93; y < 125; y++)
    for (int x = 2; x < 62; x++) put(x, y, 184, 170, 132);
  // rules that scroll with the paper
  const int frac = ((cnt * STEP_US + acc) * 256) / (5 * STEP_US);
  const int paper = (ch * 256 + frac) % 20480;
  for (int k = 0; k < 4; k++) {
    const int x = 61 - (paper + k * 20480) / 1280;
    if (x < 2) break;
    for (int y = 93; y < 125; y++) put(x, y, 168, 152, 114);
  }
  for (int x = 2; x < 62; x++) put(x, 108, 150, 74, 56);

  int prev = -1;
  const int wcur = w >> 8;
  for (int x = 2; x < 62; x++) {
    const int D = (61 - x) * 1280;
    int val;
    if (D < frac) {
      val = wcur + fdiv((chart[ch] - wcur) * D, frac ? frac : 1);
    } else {
      const int kk = (D - frac) >> 8, r = (D - frac) & 255;
      const int a = chart[(ch - kk) & 511], b = chart[(ch - kk - 1) & 511];
      val = a + (((b - a) * r) >> 8);
    }
    int y = 108 - ((((val - 4096) * 130) + 2048) >> 12);
    y = y < 94 ? 94 : y > 122 ? 122 : y;
    const int top = (prev < 0 || y < prev) ? y : prev;
    const int bot = ((prev < 0 || y > prev) ? y : prev) + 2;
    for (int yy = top; yy <= bot; yy++) put(x, yy, 22, 26, 66);
    prev = y;
  }
  // the pen
  for (int yy = prev - 1; yy <= prev + 2; yy++)
    for (int x = 59; x < 62; x++) put(x, yy, 214, 40, 30);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }

  // the room
  for (int y = 0; y < 90; y++) {
    const int r = BGROW[y * 3], g = BGROW[y * 3 + 1], b = BGROW[y * 3 + 2];
    for (int x = 0; x < W; x++) put(x, y, r, g, b);
  }

  const int s14 = SQ1[c >> 10];
  const int ph = (int)(phi >> 22);
  const int cs = SIN[(ph + 256) & 1023], sn = SIN[ph];
  const int yc = HY + ((CQ * c) >> 20);                         // the collar
  const int py = yc + 192;                                      // where the hanger meets the lever
  const int xf = XE + ((XP - XE) * rho) / (256 + rho);          // the fulcrum
  const int ey = YF + (((YF - py) * rho) >> 8);                 // the lever's valve end
  const int half = slot >> 1;
  int pin = YF - (yr >> 12);                                    // the rod's pin: the valve's own signal
  pin = pin < ey - half ? ey - half : pin > ey + half ? ey + half : pin;

  // spindle, down behind the flywheel
  capsule(HX, HY, HX, FCY, 24, 1, 256);
  drawBelts();

  // the steam pipe, a section: walls and a dark bore
  slab(0, 42, 63, 49, 0, 0, 256);
  for (int y = 44; y <= 47; y++)
    for (int x = 0; x < W; x++) put(x, y, x < 15 ? 14 : 6, x < 15 ? 32 : 12, x < 15 ? 48 : 20);
  const int so = s < 0 ? 0 : s;
  if (so > 40000) {
    const int dl = 2 + ((so * 4) >> 20);
    const int sp = (int)(stm >> 26);
    int bright = (so * 256) >> 19;
    bright = bright > 256 ? 256 : bright;
    const int r = 60 + ((150 * bright) >> 8), g = 80 + ((170 * bright) >> 8), b = 96 + ((150 * bright) >> 8);
    for (int k = 0; k < 6; k++) {
      const int x0 = 15 + ((sp + k * 10) & 63) % 56;
      for (int x = x0; x < x0 + dl && x < W; x++) {
        put(x, 45, r, g, b);
        put(x, 46, r, g, b);
      }
    }
  }

  // the gauge on a riser: the steam chest's pressure
  capsule(880, 656, 880, 688, 16, 0, 256);
  ball(880, 560, 100, 3, 256);
  disc(880, 560, 74, 10, 18, 22);
  const int na = (-384 + ((768 * so) >> 20)) & 1023;
  capsule(880, 560, 880 + ((58 * SIN[na]) >> 14), 560 - ((58 * SIN[(na + 256) & 1023]) >> 14), 12, 4, 256);

  // lever post, rod, valve housing and the butterfly in it
  capsule(xf, YF, xf, 672, 16, 0, 256);
  capsule(XE, pin, XE, 720, 16, 1, 256);
  ring(VCX, VCY, 104, 72, 0, 0, 256);
  disc(VCX, VCY, 72, 8, 14, 22);
  const int al = (((ONE - v) * 256) >> 20) & 1023;
  const int ca = SIN[(al + 256) & 1023], sa = SIN[al];
  capsule(VCX - ((67 * ca) >> 14), VCY - ((67 * sa) >> 14), VCX + ((67 * ca) >> 14), VCY + ((67 * sa) >> 14), 16, 3, 256);

  drawFlywheel();

  // lever, with its slotted end
  capsule(XP, py, XE, ey, 24, 1, 256);
  capsule(XE, ey - half, XE, ey + half, 40 + ((slot - 48) >> 3), 1, 256);
  capsule(XE, ey - half, XE, ey + half, 20, 0, 256);
  ball(XE, pin, 26, 3, 256);
  ball(xf, YF, 28, 3, 256);
  slab(28, 52, 37, 56, 0, 0, 256);

  // governor
  slab(21, 0, 44, 2, 0, 0, 256);
  slab(28, 3, 37, 5, 0, 0, 256);
  const int ra = 20 + ((12 * h256) >> 8);
  const int rb = 56 + ((28 * h256) >> 8);
  const int reach = (LA * s14) >> 14, reachM = (MM * s14) >> 14;
  const int by0 = HY + ((LA * c) >> 20), bym = HY + ((MM * c) >> 20);
  const int tilt = (TILT * s14) >> 14;
  const int tiltM = (tilt * MM) / LA;
  for (int o = 0; o < 2; o++) {
    const int sg = ((o == 0) == (sn >= 0)) ? -1 : 1;
    if (o == 1) {
      capsule(492, yc, 548, yc, 35, 3, 256);
      capsule(XP, yc, XP, py, 16, 1, 256);
    }
    const int depth = sg * sn;
    const int dim = 202 + ((54 * depth) >> 14);
    const int bx = HX + sg * ((reach * cs) >> 14);
    const int by = by0 + ((tilt * depth) >> 14);
    const int ax = HX + sg * ((reachM * cs) >> 14);
    const int ay = bym + ((tiltM * depth) >> 14);
    capsule(ax, ay, sg > 0 ? 548 : 492, yc - 16, 16, 1, dim);
    capsule(HX, HY, bx, by, ra, 2, dim);
    ball(bx, by, rb + ((rb * depth) >> 17), 4, dim);
  }
  ball(HX, HY, 36, 3, 256);

  // the furnace's light
  const int fk = ((205 + ((SIN[g1 >> 22] * 30) >> 14) + ((SIN[g2 >> 22] * 20) >> 14)) * sup) >> 20;
  for (int y = 56; y < 90; y++)
    for (int x = 0; x < W; x++) {
      const int g = (GL[(y - 56) * 64 + x] * fk) >> 8;
      if (g == 0) continue;
      const int i = (y * W + x) * 3;
      int vv = fb[i] + ((g * 160) >> 8);
      fb[i] = (uint8_t)(vv > 255 ? 255 : vv);
      vv = fb[i + 1] + ((g * 60) >> 8);
      fb[i + 1] = (uint8_t)(vv > 255 ? 255 : vv);
      vv = fb[i + 2] + ((g * 10) >> 8);
      fb[i + 2] = (uint8_t)(vv > 255 ? 255 : vv);
    }

  drawChart();

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int i = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
    }
  PFCanvas::present();
}
}  // namespace Flyball
