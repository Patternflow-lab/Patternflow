// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Branch Cut
// Author:  patternflow-lab
// Lineage: original, pattern round 683; the angle of a complex Ginzburg-Landau field on 40 by 72 cells, read as light that jumps where the angle comes full circle
// Twin:    incoming/pattern-study/patterns/branch-cut.js (the JavaScript is the source of truth)
//
// The device's copy of Branch Cut, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, thirty a second, moves 40 x 72 cells of
// the field, ten reads and a dozen multiplies a cell, and turns some 600 cells
// about each point. One point a tick is carried on: a division and ten
// multiplies a cell. Only a knob that sends all four points off at once
// carries four. A frame takes the angle at 33 x 65
// corners, and each of the 8192 LEDs a weighted sum of four and a table. The
// one or two LEDs across an edge take one more table. setup() builds the
// tables and runs the first 8 seconds. The statics hold the field, 23 KB, so
// that it stays in fast memory; PFMem gives 12 KB for the colours and the
// edges. No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BranchCut {
const char* NAME = "Branch Cut";
const char* const KNOB_LABELS[4] = {"Points", "Wind", "Lean", "Reach"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t X = 40, Y = 72;            // the field, two LEDs to a cell, four cells past the panel on every side
constexpr int32_t ONE = 16384;
constexpr int32_t TICK = 33333;              // microseconds
constexpr int32_t NP = 4;                    // points the light turns round, at most
constexpr int32_t EVEN = 2621, HOLD = 4600;  // how fast the light evens out between cells, and how hard it is pulled back to full, Q14 a tick
constexpr int32_t WOUND = 60;                // ticks a tap winds for
constexpr int32_t FULL = 32000;
static const uint32_t RAMP[7] = {0x000000, 0x000e24, 0x002a4c, 0x04626e, 0x1c9c80, 0x86cc9c, 0xfff0d8};
static const uint32_t RATE[10] = {2210000, 1610000, 2800000, 1950000, 1270000, 2460000, 1780000, 1440000, 1100000, 2630000};  // the slow clocks, 2^32 to a turn
// where each point is at home with Points at 0, at a half and at 1, in cells from the middle
static const int8_t HX[NP][3] = {{0, -6, -6}, {0, -6, 6}, {7, 7, 6}, {-6, -6, -6}};
static const int8_t HY[NP][3] = {{-13, -18, -25}, {13, 18, 25}, {0, 0, -9}, {9, 9, 9}};

float pointsK = 0.0f, windK = 2.0f, leanK = 0.0f, reachK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];   // Q14, Bhaskara's rational sine
static int16_t ATAN[1025];  // an eighth of a turn, 8192, by the slope in 1024ths
static int16_t field[4][X * Y];
static int16_t *a = field[0], *b = field[1], *c = field[2], *d = field[3];  // the light as two numbers to a cell, now and on the next tick
static uint32_t* LUT = nullptr;  // the colour by the angle, in 1024ths of a turn
static int32_t* PER = nullptr;   // one over how much angle an LED takes in, by 16ths of it
static int32_t EX[X], P[2][33], S[2][33];
static int32_t px[NP], py[NP], tx[NP], ty[NP], way[NP];
static uint32_t rs, ph[10];
static int32_t acc, turn, pace, lean, k1, k3, k4, wind, owe, sway, grip, tap, go, flat;

static inline int32_t clip(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t imin(int32_t p, int32_t q) { return p < q ? p : q; }
static inline int32_t imax(int32_t p, int32_t q) { return p > q ? p : q; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wrap(int32_t v) { return (int16_t)(uint16_t)v; }  // the short way round
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t v) {
  const int32_t i = (v >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (v & 63)) >> 6);
}
static inline int32_t clock(int32_t i) { return (int32_t)(ph[i] >> 16); }
// the angle of (u, v), 65536 to a turn
static inline int32_t angle(int32_t u, int32_t v) {
  const int32_t p = mag(u), q = mag(v);
  int32_t t = p >= q ? (p ? ATAN[(q * 1024) / p] : 0) : 16384 - ATAN[(p * 1024) / q];
  if (u < 0) t = 32768 - t;
  return (v < 0 ? -t : t) & 65535;
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}

// where the points want to be, 256ths of a cell: each wanders about its home, and K1 brings them in from the sides one after another
static void wish() {
  const int32_t lone = k1 < 0 ? -k1 : 0, half = k1 < 128 ? 0 : 1, part = clip(k1, 0, 255) * 2 - half * 256;
  for (int32_t n = 0; n < NP; n++) {
    const int32_t u = sin16(clock(n) + n * 17000) * 6 + sin16(clock(n + 5) + n * 9000) * 5, v = sin16(clock(n + 3) + n * 23000) * 9 + sin16(clock((n + 7) % 10) + n * 31000) * 6;
    const int32_t far = n < 2 ? 0 : (n == 2 ? 1 : -1) * clip(256 * (n - 1) - k1 * 2, 0, 256);
    tx[n] = X * 128 - 128 + HX[n][half] * 256 + (HX[n][half + 1] - HX[n][half]) * part + far * 44 + (u >> 6);
    ty[n] = Y * 128 - 128 + HY[n][half] * 256 + (HY[n][half + 1] - HY[n][half]) * part + (v >> 6);
  }
  ty[0] += lone * 13;  // alone, the first one takes the middle and the second one leaves below
  ty[1] += lone * 56;
}
// the light at a cell, were the points alone in the world
static void about(int32_t x, int32_t y, int16_t* p, int16_t* q) {
  int32_t t = 0;
  for (int32_t n = 0; n < NP; n++) t += angle(x * 256 - px[n], y * 256 - py[n]);
  p[y * X + x] = (int16_t)sin16(t + 16384);
  q[y * X + x] = (int16_t)sin16(t);
}
// which way the light already curls round a point: how far the angle three cells out is ahead of the angle nine cells out
static int32_t curl(int32_t n) {
  const int32_t cx = clip((px[n] + 128) >> 8, 9, X - 10), cy = clip((py[n] + 128) >> 8, 9, Y - 10), at = cy * X + cx;
  static const int8_t step4[4] = {1, X, -1, -X};
  int32_t t = 0;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t i = at + 3 * step4[k], j = at + 9 * step4[k];
    t += wrap(angle(c[i], d[i]) - angle(c[j], d[j]));
  }
  return t < 0 ? -1 : 1;
}
// how much the light turns round the corner of four cells: 65536 where a point is, 0 elsewhere
static int32_t turns(int32_t x, int32_t y) {
  const int32_t i = y * X + x, p = angle(a[i], b[i]), q = angle(a[i + 1], b[i + 1]), u = angle(a[i + X + 1], b[i + X + 1]), v = angle(a[i + X], b[i + X]);
  return wrap(q - p) + wrap(u - q) + wrap(v - u) + wrap(p - v);
}
// A point moves, and takes the light with it: every cell is turned by as much as the point turned, seen from there. Left to itself
// the light would hang on where it was.
static void carry(int32_t n, int32_t u, int32_t v) {
  const int32_t cx = px[n] >> 8, cy = py[n] >> 8;
  const bool inside = cx > 0 && cy > 0 && cx < X - 2 && cy < Y - 2;
  int32_t x0 = px[n], y0 = py[n], far = 65536;  // from four cells out the turn is as good as a straight line's
  if (!inside || turns(cx, cy) <= 0) {
    // the light does not turn in the point's own cell: where nearby does it?
    int32_t near = 1 << 30;
    for (int32_t y = imax(1, cy - 5); y <= imin(Y - 3, cy + 5); y++)
      for (int32_t x = imax(1, cx - 5); x <= imin(X - 3, cx + 5); x++) {
        const int32_t r = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (r >= near || turns(x, y) <= 0) continue;
        near = r;
        x0 = x * 256 + 128;
        y0 = y * 256 + 128;
        far = 1 << 30;
      }
  }
  px[n] += u;
  py[n] += v;
  const int32_t mx = (x0 + px[n]) >> 1, my = (y0 + py[n]) >> 1;
  int16_t *to = a, *up = b;
  for (int32_t y = 0; y < Y; y++) {
    const int32_t g = (y * 256 - my) >> 2, gg = g * g, gu = g * u;
    for (int32_t x = 0; x < X; x++, to++, up++) {
      const int32_t f = (x * 256 - mx) >> 2, r = f * f + gg, p = *to, q = *up;
      int32_t k, w;  // Q14
      if (r < far) {
        const int32_t t = angle(x * 256 - px[n], y * 256 - py[n]) - angle(x * 256 - x0, y * 256 - y0);
        k = sin16(t + 16384);
        w = sin16(t);
      } else {
        w = ((gu - f * v) * 16) / (r >> 8);
        k = ONE - ((w * w) >> 15);
      }
      *to = (int16_t)clip((p * k - q * w + 8192) >> 14, -FULL, FULL);
      *up = (int16_t)clip((p * w + q * k + 8192) >> 14, -FULL, FULL);
    }
  }
}
static void step() {
  for (int32_t i = 0; i < 10; i++) ph[i] += RATE[i];
  wish();
  // one point a tick has its turn to move, and any point a knob has sent far off moves every tick
  go = (go + 1) & 3;
  for (int32_t n = 0; n < NP; n++) {
    const int32_t u = tx[n] - px[n], v = ty[n] - py[n];
    if (u * u + v * v > 1048576) carry(n, clip(u >> 4, -320, 320), clip(v >> 4, -320, 320));
    else if (n == go) carry(n, (u + 2) >> 2, (v + 2) >> 2);
  }
  for (int32_t x = 0; x < X; x++) {
    about(x, 0, c, d);
    about(x, Y - 1, c, d);
  }
  for (int32_t y = 1; y < Y - 1; y++) {
    about(0, y, c, d);
    about(X - 1, y, c, d);
    const int16_t *f = a + y * X, *g = b + y * X;
    int16_t *to = c + y * X, *up = d + y * X;
    for (int32_t x = 1; x < X - 1; x++) {
      const int32_t p = f[x], q = g[x], m = ONE - ((p * p + q * q) >> 14);  // how far short of full
      const int32_t lp = f[x - 1] + f[x + 1] + f[x - X] + f[x + X] - 4 * p, lq = g[x - 1] + g[x + 1] + g[x - X] + g[x + X] - 4 * q;
      const int32_t h = (m * HOLD + 8192) >> 14;
      to[x] = (int16_t)clip(p + ((lp * EVEN + h * p + 8192) >> 14), -FULL, FULL);
      up[x] = (int16_t)clip(q + ((lq * EVEN + h * q + 8192) >> 14), -FULL, FULL);
    }
  }
  if (tap > 0) tap--;
  const int32_t wound = (tap * (WOUND - tap) * grip) >> 4, wrung = clip(owe, -700, 700);
  owe -= wrung;
  for (int32_t n = 0; n < NP; n++) {
    // the light is held down at each point, so the turn in it stays there
    const int32_t cx = (px[n] + 128) >> 8, cy = (py[n] + 128) >> 8;
    for (int32_t y = imax(1, cy - 2); y <= imin(Y - 2, cy + 2); y++)
      for (int32_t x = imax(1, cx - 2); x <= imin(X - 2, cx + 2); x++) {
        const int32_t u = x * 256 - px[n], v = y * 256 - py[n], k = 1024 - ((u * u + v * v) >> 8), i = y * X + x;  // out to two cells
        if (k <= 0) continue;
        c[i] = (int16_t)(c[i] - ((c[i] * k) >> 12));
        d[i] = (int16_t)(d[i] - ((d[i] * k) >> 12));
      }
    // and turned about it, a little one way and the other, and half a turn for a tap
    const int32_t swing = (sin16(clock((n * 3 + 2) % 10) + n * 11000) * sway) >> 14;
    if (tap == WOUND - 1) way[n] = curl(n);
    const int32_t g = wind + swing + way[n] * wound + wrung;
    if (px[n] < -2560 || px[n] > (X + 10) * 256) continue;
    const int32_t x0 = imax(1, (px[n] - 2600) >> 8), x1 = imin(X - 2, (px[n] + 2600) >> 8), y0 = imax(1, (py[n] - 3600) >> 8), y1 = imin(Y - 2, (py[n] + 3600) >> 8);
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t u = x * 256 - px[n];
      EX[x] = imin(imin(x, X - 1 - x) * 1400, imax(0, 16384 - ((u * u * 5) >> 11)));
    }
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t v = y * 256 - py[n], e = (g * imin(imin(y, Y - 1 - y) * 1400, imax(0, 16384 - ((v * v) >> 10)))) >> 14;
      if (!e) continue;
      int16_t *to = c + y * X, *up = d + y * X;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t w = (e * EX[x]) >> 14, k = (w * w) >> 15, p = to[x], q = up[x];
        to[x] = (int16_t)clip(p - ((w * q + k * p + 8192) >> 14), -FULL, FULL);
        up[x] = (int16_t)clip(q + ((w * p - k * q + 8192) >> 14), -FULL, FULL);
      }
    }
  }
  int16_t *p = a, *q = b;
  a = c;
  b = d;
  c = p;
  d = q;
  // The light goes round only as far as it must to keep a clean edge across the picture: too dark and it turns one way, too full and it turns back.
  int32_t n = 0;
  lean = k3 + ((sin16(clock(9)) * 170) >> 14);  // which way the folds lie wanders too
  for (int32_t y = 6; y < Y - 4; y += 4) {
    const int32_t base = (turn >> 8) + (y - 36) * lean * 4;
    for (int32_t x = 6; x < X - 4; x += 4)
      if (((angle(a[y * X + x], b[y * X + x]) + base) & 65535) < 20000) n++;
  }
  const int32_t goal = clip((36 + ((sin16(clock(8)) * 12) >> 14) - n) * 1800, -60000, 60000);  // 256ths of a 65536th of a turn, a tick
  pace += (goal - pace) >> 5;
  turn = (turn + pace) & 16777215;
}

// what the knobs decide once
static void turned(int32_t n1, int32_t n2, int32_t n3, int32_t n4) {
  const int32_t more = imax(0, n2 - 512), many = imax(0, n1);
  k1 = n1;
  k3 = n3;
  const int32_t was = wind;
  wind = (((n2 * 56 - more * 8) >> 8) * (512 - many)) >> 9;
  sway = 20 + ((n2 * 110 - more * 90) >> 8);
  owe += (wind - was) * 180;  // a turn of K2 is wrung into the light at once, not over the next ten seconds
  grip = imax(4, 20 - (more >> 5) - (many >> 5));  // a tap winds less where the light is wound or crowded already, or it would tear
  if (n4 == k4) return;
  k4 = n4;
  const int32_t reach = 680 + k4 * (k4 < 0 ? 2 : 3);  // how much of a fold is lit, in 1024ths
  flat = reach >> 3;  // as far as an edge cools where the light is flat
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t u = i >= reach ? 0 : ((reach - i) * 1536) / reach, l = (u * u) / 1536;  // 0 to 1536
    const int32_t k = imin(5, l >> 8), f = l - (k << 8);
    uint32_t col = 0;
    for (int32_t j = 16; j >= 0; j -= 8) {
      const int32_t p = (RAMP[k] >> j) & 255, q = (RAMP[k + 1] >> j) & 255;
      col = col << 8 | (uint32_t)(p + (((q - p) * f) >> 8));
    }
    LUT[i] = col;
  }
}

void setup() {
  if (!LUT) LUT = (uint32_t*)PFMem::alloc(1025 * sizeof(uint32_t));
  if (!PER) PER = (int32_t*)PFMem::alloc(2048 * sizeof(int32_t));
  if (!LUT || !PER) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 1024; i++) ATAN[i] = (int16_t)(8 * i + ((i * (1024 - i) * (2552 + ((692 * i) >> 10))) >> 20));
  for (int32_t i = 1; i < 2048; i++) PER[i] = 1048576 / i;
  acc = pace = lean = tap = go = 0;
  for (int32_t n = 0; n < NP; n++) way[n] = 0;
  k4 = 999;
  owe = wind = 0;
  turned(0, 512, 0, 15);  // where the Lab opens the knobs
  rs = esp_random();
  if (!rs) rs = 1;
  for (int32_t i = 0; i < 10; i++) ph[i] = (uint32_t)rnd(65536) << 16;
  turn = rnd(65536) * 256;
  wish();
  for (int32_t n = 0; n < NP; n++) {
    px[n] = tx[n];
    py[n] = ty[n];
  }
  for (int32_t y = 0; y < Y; y++)
    for (int32_t x = 0; x < X; x++) about(x, y, a, b);
  for (int32_t i = 0; i < 240; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pointsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &windK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!LUT || !PER) return;
  turned(clip(PFMath::ifloor(pointsK * 256.0f), -256, 256), clip(PFMath::ifloor(windK * 256.0f), 0, 1024), clip(PFMath::ifloor(leanK * 256.0f), -256, 256), clip(PFMath::ifloor(reachK * 256.0f), -256, 256));
  if (input.btnPressed[0]) tap = WOUND;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    step();
  }
}

static inline uint32_t faded(uint32_t col, int32_t by) { return (((col & 0xff00ff) * (uint32_t)by) >> 8 & 0xff00ff) | (((col & 0xff00) * (uint32_t)by) >> 8 & 0xff00); }
static inline void led(int32_t x, int32_t y, int32_t t, int32_t g, int32_t cool, int32_t dim) {
  const int32_t f = t & 65535, up = 65536 - f, i = f >> 6;  // past the edge, and short of it
  uint32_t col;
  if (f < 8 * g || up < 8 * g)  // the edge passes through this LED: it takes so much of the light and so much of the dark
    col = faded(LUT[cool], f < up ? 128 + ((f * PER[g]) >> 16) : 128 - ((up * PER[g]) >> 16));
  else
    col = LUT[i < 256 ? i + ((cool * (256 - i)) >> 8) : i];
  if (!col) return;
  if (dim < 256) col = faded(col, dim);
  PFCanvas::setPixel(x, y, col >> 16, (col >> 8) & 255, col & 255);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!LUT || !PER) {
    PFCanvas::present();
    return;
  }
  for (int32_t j = 0; j <= 64; j++) {
    int32_t *p1 = P[j & 1], *s1 = S[j & 1];
    const int32_t r = (j + 4) * X + 4, base = (turn >> 8) + (j - 32) * lean * 4;
    for (int32_t i = 0; i <= 32; i++) {
      const int32_t u = a[r + i], v = b[r + i], q = mag(u), w = mag(v);
      p1[i] = (angle(u, v) + base) & 65535;
      s1[i] = imin(256, (q > w ? q + ((3 * w) >> 3) : w + ((3 * q) >> 3)) >> 5);
    }
    if (!j) continue;
    const int32_t *p0 = P[(j - 1) & 1], *s0 = S[(j - 1) & 1], y = 2 * j - 2;
    for (int32_t i = 0; i < 32; i++) {
      const int32_t o = p0[i], d1 = wrap(p0[i + 1] - o), d2 = wrap(p1[i] - o), d3 = d2 + wrap(p1[i + 1] - p1[i]);
      const int32_t ax = mag(d1 + d3 - d2), ay = mag(d2 + d3 - d1);
      const int32_t g = clip((ax > ay ? ax + ((3 * ay) >> 3) : ay + ((3 * ax) >> 3)) >> 6, 1, 2047);  // the angle one LED takes in, by 16ths
      const int32_t cool = (imax(0, 32 - g) * flat) >> 5;  // light drawn out wide is cooler at its edge than light in a tight turn
      const int32_t dim = (s0[i] + s0[i + 1] + s1[i] + s1[i + 1]) >> 2;
      led(2 * i, y, o + ((3 * d1 + 3 * d2 + d3) >> 4), g, cool, dim);
      led(2 * i + 1, y, o + ((9 * d1 + d2 + 3 * d3) >> 4), g, cool, dim);
      led(2 * i, y + 1, o + ((d1 + 9 * d2 + 3 * d3) >> 4), g, cool, dim);
      led(2 * i + 1, y + 1, o + ((3 * d1 + 3 * d2 + 9 * d3) >> 4), g, cool, dim);
    }
  }
  PFCanvas::present();
}
}  // namespace BranchCut
