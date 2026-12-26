// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Meet Me Halfway
// Author:  patternflow-lab
// Lineage: Jos Stam, Stable Fluids (1999), in whole numbers; the pressure by successive over-relaxation (David Young, 1950); John Steinhoff and David Underhill's vorticity confinement (1994). The two kinds of smoke on one air, pattern round 724
// Twin:    incoming/pattern-study/patterns/meet-me-halfway.js (the JavaScript is the source of truth)
//
// The device's copy of Meet Me Halfway, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The air and the smoke go on by one step fifteen times a second, and
// each step is done in two halves, a thirtieth of a second apart, of about the
// same work. A half carries 64 rows of 38 places of smoke, a look back up the
// wind and three multiplies for both kinds at once. The first half also moves
// the 38 by 64 cells of air along itself, three multiplies for each of its two
// ways, and spins up what turns. The second makes the air thick and lets the
// pressure settle, eight times over every other cell, a multiply each.
// A frame lies between the last two steps: 34 places of smoke across a row, a
// multiply and then the light for each kind, and the LEDs between two places
// take the middle of theirs. Two look-ups for a lit LED give its colour, out of
// ramps made again when the last knob turns. The first frame runs eight seconds
// of smoke, 240 halves. No divide in the loop, nothing is a float but the
// knobs, and nothing is allocated after setup(). The pressure stays in fast
// memory, 21 KB of statics; PFMem gives 21 KB for the air and 70 KB for the
// smoke and the ramps.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace MeetMeHalfway {
const char* NAME = "Meet Me Halfway";
const char* const KNOB_LABELS[4] = {"Side", "Pairs", "Body", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 33333;  // microseconds, 30 ticks a second; two of them carry the air and the smoke on by one step
constexpr int32_t M = 3, NX = 34 + 2 * M, NY = 66, NN = NX * NY;  // the air, a cell to two LEDs, three cells wider than the panel on each side, with one more all round
constexpr int32_t DY = 130, ND = NX * DY;  // the smoke, as wide a place as the air's but only an LED high, since most of it lies along the streams
constexpr uint32_t LANES = 0x07ff07ffu;  // two kinds of smoke in one number, 11 bits each: from the left above, from the right below
constexpr int32_t NS = 5;  // streams at the most: left, right, left, right, left
constexpr int32_t HIGH_[NS] = {37, 28, 10, 56, 62};  // where they come in, in cells from the top
constexpr uint32_t RATE[NS * 3] = {5970000u, 7750000u, 6670000u, 7260000u, 5480000u, 8400000u, 10070000u, 9150000u, 8070000u, 9530000u, 1800000u, 2200000u, 2600000u, 1400000u, 2000000u};  // how fast each one's place, aim and strength go round, 4294967296ths of a turn in a step
constexpr uint32_t LEFT_[5][5] = {  // what a depth of smoke looks like going up, for five places of the last knob
  {0x000000, 0x0e2e29, 0x276d5a, 0x58b18e, 0xcde8c1}, // sea green
  {0x000000, 0x0d2c2b, 0x256d60, 0x53b093, 0xcce8c4}, // jade
  {0x000000, 0x0d2b31, 0x246e66, 0x4db097, 0xc8e8c8}, // green teal
  {0x000000, 0x11263e, 0x245c7c, 0x469ab5, 0xbee0de}, // lagoon
  {0x000000, 0x12203d, 0x2a4d7c, 0x598ab9, 0xbfd5e6}, // blue
};
constexpr uint32_t RIGHT_[5][5] = {
  {0x000000, 0x3d2011, 0x93582c, 0xd7ab5c, 0xf5e7b6}, // copper and gold
  {0x000000, 0x3b1a15, 0x92482f, 0xd19164, 0xf2dab0}, // ember
  {0x000000, 0x36131a, 0x7e393e, 0xc37967, 0xeecca9}, // garnet
  {0x000000, 0x2e132e, 0x723959, 0xc07487, 0xedc3bc}, // dusk rose
  {0x000000, 0x1e1439, 0x4f427b, 0x9583bf, 0xd8c9ee}, // lilac
};

float sideK = 0.0f, pairsK = 2.0f, bodyK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025], BELL[64], REC[512], LAMP[W_ / 2 + 2];
static int32_t p_[NN], w_[NN];  // the pressure and what it has to undo are read the most, so they stay in fast memory
static int16_t *u_ = nullptr, *v_ = nullptr, *u2 = nullptr, *v2 = nullptr;
static uint32_t *before = nullptr, *now_ = nullptr, *next_ = nullptr, *one = nullptr, *two = nullptr;
static uint32_t ph[NS * 3], rows[3][W_ / 2 + 2];
static int32_t k_[4], want[4], on[NS], opened[NS], gust[NS], acc = 0, puff = 0, hue = -1000, half = 0, swing = 0;
static uint32_t steps = 0;
static bool first = true, ready = false, gone = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t at(int32_t i) { return sin14((int32_t)(ph[i] >> 16)); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

// The colours of 1024 depths of smoke, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    uint32_t c = 0;
    int32_t top = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | (uint32_t)v, top = imax(top, v);
    }
    C[i] = top > 14 ? c : 0;  // under what the panel shows
  }
}

void setup() {
  if (!ready) {
    int16_t* air = (int16_t*)PFMem::alloc(4 * NN * sizeof(int16_t));
    uint32_t* rest = (uint32_t*)PFMem::alloc((3 * ND + 2048) * sizeof(uint32_t));
    if (!air || !rest) return;
    u_ = air, v_ = air + NN, u2 = air + 2 * NN, v2 = air + 3 * NN;
    before = rest, now_ = rest + ND, next_ = rest + 2 * ND, one = rest + 3 * ND, two = one + 1024;
    ready = true;
  }
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 64; i++) {  // a soft bump, by 45ths of its reach, 256ths
    const int32_t t = 256 - ((i * i) >> 3);
    BELL[i] = (int16_t)(t > 0 ? (t * t) >> 8 : 0);
  }
  for (int32_t i = 0; i < 512; i++) REC[i] = (int16_t)(1048576 / (i * 32 + 64));
  for (int32_t i = 0; i < W_ / 2 + 2; i++) {  // the light falls some way in and goes down towards the two sides, for each place across, 256ths
    const int32_t x = clip(i < 17 ? 2 * i - 2 : 65 - 2 * i, 0, 18);
    LAMP[i] = (int16_t)(62 + ((x * x * (54 - 2 * x) * 312) >> 14));
  }
  for (int32_t i = 0; i < NN; i++) u_[i] = v_[i] = u2[i] = v2[i] = 0;
  for (int32_t i = 0; i < ND; i++) before[i] = now_[i] = next_[i] = 0;
  memset(p_, 0, sizeof(p_)), memset(on, 0, sizeof(on)), memset(opened, 0, sizeof(opened)), memset(gust, 0, sizeof(gust));
  first = true, gone = false, acc = 0, puff = 0, hue = -1000, half = 0, swing = 0, steps = 0;
}

// The air carries the smoke, which thins as it goes: half the panel's rows from y0 on. A place looks back by a slightly different part of an LED every step, so that rounding never piles up into lines.
static void carry(int32_t y0) {
  const int32_t dith = (int32_t)(hash(steps) & 127u), fine = 64 - dith, drift = k_[0] * 4 + swing - fine;
  const uint32_t fall = gone ? 4 : 6, keep = gone ? 0x007f007fu : 0x001f001fu;
  const uint32_t* a = now_;
  for (int32_t y = y0; y < y0 + H_ / 2; y++) {
    const int32_t row = (((y - 1) >> 1) + 1) * NX, q = (y - 1) & 1 ? NX : 0;
    const int16_t *U = u_ + row, *Ub = U + q, *V = v_ + row, *Vb = V + q;
    uint32_t* to = next_ + y * NX;
    for (int32_t x = 1; x < NX - 1; x++) {
      const int32_t bx = clip((x << 12) - ((U[x] + Ub[x]) >> 1) - drift, 4096, (NX - 2) * 4096), by = clip((y << 12) - (V[x] + Vb[x]) + fine, 4096, (DY - 2) * 4096);
      const uint32_t* s = a + (by >> 12) * NX + (bx >> 12);
      const uint32_t f = (uint32_t)(bx & 4095) >> 7, g = (uint32_t)(by & 4095) >> 7;
      const uint32_t t = (((s[0] << 5) + (s[1] - s[0]) * f + 0x00100010u) >> 5) & LANES, e = (((s[NX] << 5) + (s[NX + 1] - s[NX]) * f + 0x00100010u) >> 5) & LANES, z = (((t << 5) + (e - t) * g + 0x00080008u) >> 5) & LANES;
      to[x] = z - ((z >> fall) & keep);
    }
  }
}

static inline int32_t between(const int16_t* a, int32_t f, int32_t g) {  // of four cells
  const int32_t s = a[0] + (((a[1] - a[0]) * f + 128) >> 8), t = a[NX] + (((a[NX + 1] - a[NX]) * f + 128) >> 8);
  return s + (((t - s) * g + 128) >> 8);
}

// The first half of a step: what pushes the air. The first knob leans on all of it, and hard for a moment while it turns.
static void blow() {
  steps++;
  swing += ((want[0] - k_[0]) >> 1) * 24 - swing / 8;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t e = want[i] - k_[i], d = e >> 1;
    k_[i] += d ? d : e > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < NS * 3; i++) ph[i] += RATE[i];
  puff -= (puff >> 3) + (puff > 0 ? 1 : 0);
  carry(1);
  const int32_t reach = 1280 - ((imax(0, k_[2]) * 200 - imax(0, k_[1] - 512) * 700) >> 8);
  // The air carries itself: each cell looks back up the wind, u and v in 4096ths of a cell a step.
  for (int32_t y = 1; y < NY - 1; y++) for (int32_t x = 1, n = y * NX + 1; x < NX - 1; x++, n++) {
    const int32_t bx = clip((x << 12) - u_[n], 2048, (NX - 2) * 4096 + 2047), by = clip((y << 12) - v_[n], 2048, (NY - 2) * 4096 + 2047), i = (by >> 12) * NX + (bx >> 12), f = (bx & 4095) >> 4, g = (by & 4095) >> 4;
    u2[n] = (int16_t)between(u_ + i, f, g), v2[n] = (int16_t)between(v_ + i, f, g);
  }
  // The streams blow in at the two far sides, each wandering up and down, turning its aim and drawing breath.
  gone = false;
  for (int32_t j = 0; j < NS; j++) {
    const int32_t open = clip(want[1] * 2 - j * 256, 0, 256);  // 256ths of a stream
    gust[j] += (imax(0, open - opened[j]) << 5) - (gust[j] >> 3), opened[j] = open;  // one that has just opened comes in fast
    if (open < 8 && on[j] > 8) gone = true;
    on[j] += (((open * clip(225 + ((at(j + 2 * NS) * 60) >> 14), 180, 256)) >> 8) - on[j]) >> 2;
    if (on[j] < 8) continue;
    const bool left = !(j & 1);
    const int32_t cy = HIGH_[j] * 256 + ((at(j) * 2400) >> 14), aim = (at(j + NS) * 840) >> 14, push = 6000 + (left ? k_[0] : -k_[0]) * 2 + puff + gust[j];
    for (int32_t y = imax(1, (cy >> 8) - 14); y <= imin(NY - 2, (cy >> 8) + 14); y++) for (int32_t c = 0; c < 4; c++) {
      const int32_t n = y * NX + (left ? 1 + c : NX - 2 - c), e = (BELL[imin(63, (mag(y * 256 - cy) * reach) >> 16)] * (4 - c) * on[j]) >> 10;
      u2[n] = (int16_t)(u2[n] + ((((left ? push : -push) - u2[n]) * e) >> 9)), v2[n] = (int16_t)(v2[n] + (((aim - v2[n]) * e) >> 9));
    }
  }
  // What turns is helped to go on turning.
  for (int32_t y = 1; y < NY - 1; y++) for (int32_t x = 1, n = y * NX + 1; x < NX - 1; x++, n++) w_[n] = (v2[n + 1] - v2[n - 1] - u2[n + NX] + u2[n - NX]) >> 2;
  for (int32_t y = 2; y < NY - 2; y++) for (int32_t x = 2, n = y * NX + 2; x < NX - 2; x++, n++) {
    const int32_t gx = mag(w_[n + 1]) - mag(w_[n - 1]), gy = mag(w_[n + NX]) - mag(w_[n - NX]), r = REC[imin(511, (mag(gx) + mag(gy)) >> 5)], f = (w_[n] * 50) >> 9;
    u2[n] = (int16_t)(u2[n] + ((((gy * r) >> 10) * f) >> 10)), v2[n] = (int16_t)(v2[n] - ((((gx * r) >> 10) * f) >> 10));
  }
}

// The second half: how thick the air is, and what it cannot do.
static void settle() {
  carry(1 + H_ / 2);
  const int32_t thick = 120, wide = 560 - ((k_[2] * (k_[2] < 0 ? 640 : 90) - imax(0, k_[1] - 512) * 400) >> 8);
  // Thick air drags its neighbours along.
  for (int32_t y = 1; y < NY - 1; y++) for (int32_t x = 1, n = y * NX + 1; x < NX - 1; x++, n++) {
    u2[n] = (int16_t)(u2[n] + (((((u2[n - 1] + u2[n + 1] + u2[n - NX] + u2[n + NX]) >> 2) - u2[n]) * thick) >> 8));
    v2[n] = (int16_t)(v2[n] + (((((v2[n - 1] + v2[n + 1] + v2[n - NX] + v2[n + NX]) >> 2) - v2[n]) * thick) >> 8));
  }
  // No air is made and none is lost: where more comes into a cell than leaves it, the pressure grows until it does not.
  for (int32_t y = 1; y < NY - 1; y++) for (int32_t x = 1, n = y * NX + 1; x < NX - 1; x++, n++) w_[n] = (u2[n + 1] - u2[n - 1] + v2[n + NX] - v2[n - NX]) >> 1;
  for (int32_t i = 0; i < 8; i++) for (int32_t y = 1; y < NY - 1; y++) {  // the white squares, then the black
    const int32_t x = 1 + ((y + i) & 1);
    int32_t* c = p_ + y * NX + x;
    const int32_t* d = w_ + y * NX + x;
    for (int32_t* const end = p_ + y * NX + NX - 1; c < end; c += 2, d += 2) *c += ((c[-1] + c[1] + c[-NX] + c[NX] - *d - 4 * *c) * 27 + 32) >> 6;
  }
  for (int32_t y = 1; y < NY - 1; y++) for (int32_t x = 1, n = y * NX + 1; x < NX - 1; x++, n++) u2[n] = (int16_t)(u2[n] - ((p_[n + 1] - p_[n - 1]) >> 1)), v2[n] = (int16_t)(v2[n] - ((p_[n + NX] - p_[n - NX]) >> 1));
  int16_t *tu = u_, *tv = v_;
  u_ = u2, v_ = v2, u2 = tu, v2 = tv;
  // And more smoke comes in, out of sight.
  for (int32_t j = 0; j < NS; j++) if (on[j] >= 8) {
    const bool left = !(j & 1);
    const int32_t cy = HIGH_[j] * 512 + ((at(j) * 4800) >> 14);
    for (int32_t y = imax(1, (cy >> 8) - 32); y <= imin(H_, (cy >> 8) + 32); y++) {
      const int32_t e = (BELL[imin(63, (mag(y * 256 - cy) * wide) >> 16)] * on[j]) >> 5;  // densest along the middle of the stream
      for (int32_t c = 0; c < 3; c++) {
        uint32_t& b = next_[y * NX + (left ? 1 + c : NX - 2 - c)];
        const int32_t z = (int32_t)(left ? b >> 16 : b & 2047u);
        const uint32_t t = (uint32_t)(z + ((imax(0, e - z) * (3 - c)) >> 2));
        b = left ? (t << 16) | (b & 2047u) : (b & 0x07ff0000u) | t;
      }
    }
  }
  uint32_t* const old = before;
  before = now_, now_ = next_, next_ = old;
}

static void step() {
  half ^= 1;
  if (half) blow();
  else settle();
}

void update(float dt, const InputFrame& input) {
  if (!ready) return;
  static float* const knob[4] = {&sideK, &pairsK, &bodyK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 2.5f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  static const int32_t LOW_[4] = {-256, 256, -256, -256}, TOP[4] = {256, 640, 256, 256};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], TOP[i]);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < (uint32_t)(NS * 3); i++) ph[i] = i > 1 ? hash(seed + i + i / NS) : (i ? 200000000u : 2350000000u) + (hash(seed + i) >> 3);  // it starts with the middle two coming at each other
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < 240; i++) step();  // eight seconds, until the smoke has crossed the panel
  }
  if (input.btnPressed[0]) puff = 14000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t over(uint32_t a, uint32_t b) { return a + b - ((a * b + 128) >> 8); }  // two lights on one LED, which never pass white

// How brightly a depth h of smoke shines, where g is the depth two LEDs up and to the left of it, which is where the light comes from. What lies under cut stays dark.
static inline int32_t lit(int32_t h, int32_t g, int32_t cut, int32_t low, int32_t lamp) {
  if (h < low) return 0;
  const int32_t l = ((h * clip(256 + ((h - g) >> 2), 170, 400)) >> 8) - cut;
  return l <= 0 ? 0 : imin(1023, (l * lamp) >> 8);
}

void draw() {
  if (!ready) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint32_t f = (uint32_t)imin(32, ((half * TICK + acc) * 63) >> 17);  // how far it has come from the step before to this one, 32nds
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t t = imin(1023, (k_[3] + 256) * 2), c = t >> 8;
    ramp(one, LEFT_[c], LEFT_[c + 1], t & 255), ramp(two, RIGHT_[c], RIGHT_[c + 1], t & 255);
  }
  // A thin ribbon is only the dense middle of the smoke, and it burns brighter; a broad cloud shows nearly all of it.
  const int32_t body = k_[2], cut = 300 - ((body * (body < 0 ? 340 : 60)) >> 8), low = (cut * 163) >> 8, gain = 256 - ((body * (body < 0 ? 140 : 40)) >> 8);  // under low it is dark however the light falls
  int32_t dim[W_ / 2 + 2];
  for (int32_t i = 0; i < W_ / 2 + 2; i++) dim[i] = (LAMP[i] * gain) >> 8;
  const uint32_t *A = one, *B = two;
  for (int32_t v = 0; v < H_; v++) {
    const uint32_t *a = before + (v + 1) * NX + M, *b = now_ + (v + 1) * NX + M;
    uint32_t *R = rows[v % 3], *Q = v > 1 ? rows[(v + 1) % 3] : R;  // this row and the one two above it
    for (int32_t i = 0; i < W_ / 2 + 2; i++) R[i] = (((a[i] << 5) + (b[i] - a[i]) * f + 0x00100010u) >> 5) & LANES;
    uint32_t from = 0, to = 0;  // the light of both kinds at one place of the smoke and at the next
    for (int32_t u = -2; u < W_; u += 2) {
      const int32_t i = (u >> 1) + 2;
      const uint32_t z = R[i], g = Q[i - 1];
      from = to, to = ((uint32_t)lit((int32_t)(z >> 16), (int32_t)(g >> 16), cut, low, dim[i]) << 16) | (uint32_t)lit((int32_t)(z & 2047u), (int32_t)(g & 2047u), cut, low, dim[i]);
      if (u < 0 || !(from | to)) continue;
      for (int32_t c = 0; c < 2; c++) {
        const uint32_t l = c ? (from + to) >> 1 : from, p = A[(l >> 16) & 1023u], q = B[l & 1023u];
        const uint32_t k = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
        if (k) PFCanvas::setPixel(u + c, v, (uint8_t)(k >> 16), (uint8_t)(k >> 8), (uint8_t)k);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace MeetMeHalfway
