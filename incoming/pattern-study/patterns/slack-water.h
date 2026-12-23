// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slack Water
// Author:  patternflow-lab
// Lineage: original, pattern round 682; the water is a damped wave equation on 48 by 84 cells, and each LED looks up which part of the lights its own slope of water throws to the eye
// Twin:    incoming/pattern-study/patterns/slack-water.js (the JavaScript is the source of truth)
//
// The device's copy of Slack Water, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, five or six a second, moves 48 x 84 cells of
// water, five reads and three multiplies a cell, and ten breaths of air push
// some 300 cells each. A frame reads the water for every second row of LEDs:
// six rows of cells at two ticks, twelve multiplies for each of the 20 to 40
// cells the row crosses, then four weights and four multiplies for each of the
// 35 points along it. The 8192 LEDs take theirs half way between two points,
// and a multiply and a table for each light. setup() builds the tables and runs
// the first 72 seconds of the water. The statics hold the water, 16 KB, so that
// it stays in fast memory; PFMem gives 16 KB for the two lights. No libm, and
// nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SlackWater {
const char* NAME = "Slack Water";
const char* const KNOB_LABELS[4] = {"Lamps", "Wind", "Cross", "Eye"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t X = 48, Y = 84;          // the water, in cells
constexpr int32_t TICK = 180000;           // microseconds, five or six ticks a second, drawn as a straight line from one to the next
constexpr int32_t FULL = 30000;            // as high as the water goes, 4096 to a cell
constexpr int32_t NG = 10;                 // breaths of air at once
constexpr int32_t SPAN = 128, HEAT = 16;   // each light, in quarters of an LED across, at so many heats
static const uint32_t EMBER[6] = {0x000000, 0x30100a, 0x84341a, 0xd0703a, 0xf0b070, 0xffe8c4};
static const uint32_t ICE[6] = {0x000000, 0x08182e, 0x163e68, 0x2c729c, 0x64acc4, 0xc4e6e6};
// e to the minus z squared, z in sixteenths, Q14
static const int16_t BELL[65] = {16384, 16320, 16130, 15818, 15391, 14860, 14235, 13530, 12760, 11940, 11086, 10213, 9335, 8467, 7619, 6803, 6027, 5298, 4621, 3999, 3434, 2926, 2474, 2075, 1727, 1426, 1168, 950, 766, 613, 487, 384, 300, 233, 179, 137, 104, 78, 58, 43, 32, 23, 17, 12, 9, 6, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};

struct Breath {
  int32_t n, d, x, y, rx, ry, a;
};

float lampsK = 0.0f, windK = 2.0f, crossK = 0.0f, eyeK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
static int16_t B0[32], B1[32], B2[32], B3[32];  // a smooth curve through four neighbours, by how far past the second one, in 32nds; the four weights add to 256
// How far the lights are let out where the water squeezes them, Q8, by how many 32nds of an LED of them one LED takes in: a thread
// is never drawn thinner than an eye across a room can follow. And where the lights begin at the heat that goes with it.
static int16_t LET[1024], HOT[1024];
static int16_t HX[X], HY[Y];                    // how hard the water is held, Q16
static int16_t water[2][X * Y];                 // the water now and a tick ago
static int16_t *h = water[0], *o = water[1];
static uint32_t *WARM = nullptr, *COLD = nullptr;
static int32_t APART[H], AT[H], PER[H], CAST[H];
static int32_t D[X], L[X], FX[X];
static int32_t V[4][35], Q[2][35];
static Breath G[NG];
static uint32_t rs, ph[2];
static int32_t acc, eye, lamps, cross_, k1, k2, k3, k4, wind, drop, dropX, dropY, dip, quick;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
// the sine of an angle in 65536ths of a turn
static int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// the bell at z in Q12
static int32_t bell(int32_t z) {
  if (z >= 16384) return 0;
  return BELL[z >> 8] + (((BELL[(z >> 8) + 1] - BELL[z >> 8]) * (z & 255)) >> 8);
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}
// everywhere a little, and harder near an edge, so that nothing comes back from it
static int32_t hold(int32_t i, int32_t n) { return 900 + imax(0, 5 - imin(i, n - 1 - i)) * 2200; }
// a colour of the ramp at 0 to 1019, ten bits a channel, so that two add without a carry
static uint32_t pot(const uint32_t* P, int32_t l) {
  if (l < 40) return 0;  // too dark for the panel to show
  const int32_t k = imin(4, l / 204), f = l - 204 * k;
  uint32_t c = 0;
  for (int32_t i = 16; i >= 0; i -= 8) {
    const int32_t a = (P[k] >> i) & 255, b = (P[k + 1] >> i) & 255;
    c = c << 10 | (uint32_t)(a + (b - a) * f / 204);
  }
  return c;
}
static uint32_t lamp(const uint32_t* P, int32_t u, int32_t wide, int32_t hot) {
  return pot(P, imin(1019, (bell(imin(16384, mag(u) * 2896 / wide)) * hot) >> 14));
}

// a new breath of air: how many ticks, where, how wide and how long, how strong and which way first
static void breath(Breath& g) {
  g.n = 0;
  g.d = 60 + rnd(70);
  g.x = rnd(X * 256);
  g.y = rnd(Y * 256);
  g.rx = 1040 * (200 + rnd(160)) >> 8;
  g.ry = 680 * (200 + rnd(160)) >> 8;
  const int32_t calm = 150 + ((sin16((int32_t)(ph[0] >> 16)) * 45 + sin16((int32_t)(ph[1] >> 16)) * 40) >> 14);  // the air rises and drops over minutes
  g.a = (40 * calm) >> 8;
  if (rnd(2)) g.a = -g.a;
}
static void push(int16_t* to, int32_t x, int32_t y, int32_t rx, int32_t ry, int32_t a) {
  const int32_t x0 = imax(1, (x - 3 * rx) >> 8), x1 = imin(X - 2, (x + 3 * rx) >> 8), y0 = imax(1, (y - 3 * ry) >> 8), y1 = imin(Y - 2, (y + 3 * ry) >> 8);
  for (int32_t i = x0; i <= x1; i++) FX[i] = bell(imin(16384, mag(i * 256 - x) * 4096 / rx));
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t f = (a * bell(imin(16384, mag(j * 256 - y) * 4096 / ry))) >> 10;  // Q4
    if (!f) continue;
    int16_t* c = to + j * X;
    for (int32_t i = x0; i <= x1; i++) c[i] = (int16_t)clip(c[i] + ((f * FX[i] + 131072) >> 18), -FULL, FULL);
  }
}
// the water is seen at a slant, so a ring runs across faster than it runs down
static void step() {
  ph[0] += 9300000u;
  ph[1] += 5600000u;
  for (int32_t y = 1; y < Y - 1; y++) {
    const int16_t* c = h + y * X;
    int16_t* to = o + y * X;
    int32_t left = c[0], v = c[1];
    for (int32_t x = 1; x < X - 1; x++) {
      const int32_t right = c[x + 1], w = v - to[x];
      to[x] = (int16_t)clip(v + w + ((3775 * (left + right - 2 * v) + 1342 * (c[x - X] + c[x + X] - 2 * v) - w * imax(HX[x], HY[y]) + 32768) >> 16), -FULL, FULL);
      left = v;
      v = right;
    }
  }
  for (int32_t i = 0; i < NG; i++) {
    Breath& g = G[i];
    if (g.n >= g.d) breath(g);
    g.n++;
    push(o, g.x, g.y, g.rx, g.ry, (sin16(g.n * 65536 / g.d) * g.a) >> 14);
  }
  int16_t* was = h;
  h = o;
  o = was;
}

// what the knobs decide once: where each row looks, where the lights stand, and the lights themselves
static void turned() {
  k1 = clip(PFMath::ifloor(lampsK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(windK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(crossK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(eyeK * 256.0f), -256, 256);
  wind = 96 + ((k2 * 11) >> 8) + ((k2 * k2 * 90) >> 16) + 2;  // how steep the water is taken to be
  if (k4 != eye) {
    // Where each row of the panel looks: at which row of the water, and how many cells to an LED. And how far a slope there throws
    // the light, Q8: the further off the water, the nearer it lands.
    eye = k4;
    const int32_t e = k4 + 256, per = (e * 480) >> 8;       // Q8, how much nearer the bottom row is than the top one, less one
    const int32_t top = imin(39000, 23000 + e * 40);        // cells to an LED at the top row, Q16
    int32_t at = 0;
    for (int32_t y = 0; y < H; y++) {
      PER[y] = top * 256 / (256 + ((per * y) >> 7));
      CAST[y] = imin(272, 4600000 / PER[y]);
      AT[y] = at;
      at += PER[y] + (PER[y] >> 1);
    }
    const int32_t room = (Y - 10) << 16, gap = at > room ? 0 : (room - at) >> 1;
    if (at > room)
      for (int32_t y = 0; y < H; y++) AT[y] = AT[y] / 256 * (room / (at >> 8));
    for (int32_t y = 0; y < H; y++) AT[y] += (5 << 16) + gap;
  }
  if (k1 != lamps || k3 != cross_) {
    // how far each light stands from the middle on each row, 32nds of an LED
    cross_ = k3;
    const int32_t base = k1 > 0 ? (k1 * 440) >> 8 : 0;
    for (int32_t y = 0; y < H; y++) {
      const int32_t v = 2 * y - 127, bow = 16129 - v * v;  // from one end to the other, and how near the middle
      APART[y] = base + (k3 > 0 ? ((v * k3 * 5) >> 8) - ((base * k3) >> 8) : ((bow >> 5) * -k3) >> 8);
    }
  }
  if (k1 != lamps) {
    lamps = k1;
    const int32_t wide = k1 < 0 ? 20 + ((k1 * 7) >> 8) : 20, off = k1 < 0 ? 16 + ((k1 * 16) >> 8) : 16 - ((k1 * 16) >> 8);  // quarters of an LED
    for (int32_t j = 0; j < HEAT; j++)
      for (int32_t i = 0; i < SPAN; i++) {
        const int32_t u = i - (SPAN >> 1), hot = 400 + j * 25;
        WARM[j * SPAN + i] = lamp(EMBER, u + off, wide, hot);
        COLD[j * SPAN + i] = lamp(ICE, u - off, wide, hot);
      }
  }
}

void setup() {
  if (!WARM) WARM = (uint32_t*)PFMem::alloc(SPAN * HEAT * sizeof(uint32_t));
  if (!COLD) COLD = (uint32_t*)PFMem::alloc(SPAN * HEAT * sizeof(uint32_t));
  if (!WARM || !COLD) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 32; i++) {
    const int32_t j = 32 - i;
    B0[i] = (int16_t)((j * j * j + 384) / 768);
    B3[i] = (int16_t)((i * i * i + 384) / 768);
    B1[i] = (int16_t)((4 * 32768 - 6 * 32 * i * i + 3 * i * i * i + 384) / 768);
    B2[i] = (int16_t)(256 - B0[i] - B1[i] - B3[i]);
  }
  for (int32_t i = 0; i < 1024; i++) {
    LET[i] = (int16_t)(i <= 64 ? 256 : 40960 / (i + 96));
    HOT[i] = (int16_t)(imin(HEAT - 1, (i * 3) >> 4) * SPAN + (SPAN >> 1));
  }
  for (int32_t i = 0; i < X; i++) HX[i] = (int16_t)hold(i, X);
  for (int32_t i = 0; i < Y; i++) HY[i] = (int16_t)hold(i, Y);
  memset(water, 0, sizeof(water));
  h = water[0];
  o = water[1];
  acc = drop = quick = 0;
  eye = lamps = cross_ = 999;
  turned();
  rs = esp_random();
  if (!rs) rs = 1;
  ph[0] = (uint32_t)rnd(65536) << 16;
  ph[1] = (uint32_t)rnd(65536) << 16;
  for (int32_t i = 0; i < NG; i++) {
    breath(G[i]);
    G[i].n = rnd(G[i].d);
  }
  for (int32_t i = 0; i < 400; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lampsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &windK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &crossK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &eyeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!WARM || !COLD) return;
  turned();
  if (input.btnPressed[0]) {
    drop = 6;
    quick = 512;  // it wakes the water, which runs three times as fast for it and slows down again as the ring goes out
    dropX = X * 128 - 768 + rnd(1536);
    dropY = Y * 100 + rnd(Y * 40);
    dip = -imin(5000, 1800000 / wind);  // as deep into calm water as into rough, as far as the water can hold it
  }
  acc += (clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * (256 + quick)) >> 8;
  while (acc >= TICK) {
    acc -= TICK;
    if (quick > 0) quick -= (quick >> 5) + 1;
    if (drop > 0) {
      drop--;
      push(h, dropX, dropY, 760, 560, dip);
      push(o, dropX, dropY, 760, 560, dip);
    }
    step();
  }
}

static inline void lit(int32_t x, int32_t y, int32_t v, int32_t w, int32_t apart) {
  const int32_t g = LET[w], j = HOT[w], a = ((v + apart) * g) >> 11, b = ((v - apart) * g) >> 11;
  const uint32_t c = ((uint32_t)(a + 64) < 128u ? WARM[j + a] : 0u) + ((uint32_t)(b + 64) < 128u ? COLD[j + b] : 0u);
  if (c) PFCanvas::setPixel(x, y, imin(255, c >> 20), imin(255, (c >> 10) & 1023), imin(255, c & 1023));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!WARM || !COLD) {
    PFCanvas::present();
    return;
  }
  const int32_t f = acc * 32 / TICK, e = 32 - f;
  // Which part of the lights an LED sees is worked out at every second LED of every second row, 32 to an LED and from the middle
  // between the lights, and the LEDs between two are half way between.
  for (int32_t j = -1; j <= 65; j++) {
    // the water along this row, from the six rows of cells about it, between one tick and the next
    const int32_t yy = 2 * j, k = clip(yy, 0, H - 1), per = PER[k], at = AT[k] + (yy - k) * (per + (per >> 1)), r = ((at >> 16) - 2) * X, q = (at >> 11) & 31;
    const int32_t b0 = B0[q], b1 = B1[q], b2 = B2[q], b3 = B3[q];
    const int32_t c0 = b0, c1 = 2 * b0 + b1, c2 = b0 + 2 * b1 + b2, c3 = b1 + 2 * b2 + b3, c4 = b2 + 2 * b3, c5 = b3;
    int32_t p = (X << 15) - 67 * (per >> 1);
    const int32_t x0 = (p >> 16) - 2, x1 = ((p + 68 * per) >> 16) + 3;
    const int16_t *was = o + r, *now = h + r;
    for (int32_t i = x0; i <= x1; i++) {
      const int16_t *a = was + i, *b = now + i;
      D[i] = e * (c0 * a[0] + c1 * a[X] + c2 * a[2 * X] + c3 * a[3 * X] + c4 * a[4 * X] + c5 * a[5 * X]) + f * (c0 * b[0] + c1 * b[X] + c2 * b[2 * X] + c3 * b[3 * X] + c4 * b[4 * X] + c5 * b[5 * X]);
    }
    // how it leans across, and what that throws to the eye
    for (int32_t i = x0 + 1; i < x1; i++) L[i] = (D[i + 1] - D[i - 1]) >> 13;
    const int32_t far = (wind * CAST[k]) >> 8;
    int32_t* v = V[j & 3];
    for (int32_t x = 0, u = -67 * 16; x < 35; x++, p += 2 * per, u += 64) {
      const int32_t n = (p >> 11) & 31, *l = L + (p >> 16);
      v[x] = u + ((((B0[n] * l[-1] + B1[n] * l[0] + B2[n] * l[1] + B3[n] * l[2]) >> 8) * far) >> 11);
    }
    if (j < 1) continue;
    // How much of the lights an LED takes in: how far its neighbours look from where it does. Light drawn out wide is thin and
    // deep, light squeezed into a thread is hot.
    const int32_t *m = V[(j - 1) & 3], *n = V[(j - 2) & 3], *z = Q[j & 1];
    int32_t* w = Q[(j - 1) & 1];
    for (int32_t x = 1; x < 34; x++) {
      const int32_t c = m[x], dx = mag(c - m[x - 1]) + mag(m[x + 1] - c), dy = mag(c - n[x]) + mag(v[x] - c);
      w[x] = imin(1023, (dx > dy ? dx + ((dy * 3) >> 3) : dy + ((dx * 3) >> 3)) >> 2);
    }
    if (j < 2) continue;
    // the two rows of LEDs from the last but one to the last
    for (int32_t i = 0; i < 2; i++) {
      const int32_t y = 2 * (j - 2) + i, apart = APART[y];
      int32_t c = n[1], d = z[1];
      if (i) {
        c = (c + m[1]) >> 1;
        d = (d + w[1]) >> 1;
      }
      for (int32_t x = 0; x < W; x += 2) {
        int32_t c2 = n[(x >> 1) + 2], d2 = z[(x >> 1) + 2];
        if (i) {
          c2 = (c2 + m[(x >> 1) + 2]) >> 1;
          d2 = (d2 + w[(x >> 1) + 2]) >> 1;
        }
        lit(x, y, c, d, apart);
        lit(x + 1, y, (c + c2) >> 1, (d + d2) >> 1, apart);
        c = c2;
        d = d2;
      }
    }
  }
  PFCanvas::present();
}
}  // namespace SlackWater
