// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Gain Ladder
// Author:  patternflow-lab
// Lineage: three-term (PID) control, from automatic ship steering (Nicolas Minorsky, "Directional stability of automatically steered bodies", 1922, from memory) and the tuning rules of John Ziegler and Nathaniel Nichols (1942, from memory); the ladder of gains, the waterfall and the drawing original, pattern round 336
// Twin:    incoming/pattern-study/patterns/gain-ladder.js (the JavaScript is the source of truth)
//
// The device's copy of Gain Ladder, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A LED is one 16-bit read out of the waterfall and three byte reads
// out of a 1024 entry colour table, nothing else: the picture is a ring of
// 128 rows of 64 cells (the error step and how pale), 16 KB taken from PFMem
// in setup(). The loops run once a row, 15 rows a second, so on the board one
// frame in four runs a row: one random draw and three multiplies for the sea,
// 64 controllers of four 64-bit multiplies each, 64 plants of four sub-steps
// of three lags, twelve more multiplies a column, and a five-tap mix across
// the row that writes its 64 cells. The first
// update runs 300 rows (20 s) so the opening is a full panel; by the study's
// ratio that one frame costs about 40 ms on the board, once. setup() builds
// three tables by integer arithmetic alone (the 64 gains of the ladder by
// repeated multiplication, an error-to-step curve of 1024 entries with an
// integer square root, and the colours), so they match the JavaScript's bit
// for bit. No libm call runs at all and nothing is allocated after setup();
// the statics come to about 15 KB, 8 KB of it the 64 by 64 ring of past
// commands the dead time reads.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GainLadder {
const char* NAME = "Gain Ladder";
const char* const KNOB_LABELS[4] = {"Integral", "Damping", "Lag", "Order"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int SUB = 4;                 // plant sub-steps a row
constexpr int32_t ROW_US = 66667;      // one row, 1/15 s
constexpr int PRIME = 300;             // rows run before the first frame, 20 s
constexpr int RING = 64;               // past commands kept per column, in rows
constexpr int32_t U_MAX = 25165824;    // the actuator limit, 1.5 in units of 2^-24
constexpr int32_t A1 = 683;            // a sub-step over the main lag of 24 rows, Q16
constexpr int CD_SUB = 20;             // the controller's own delay, 5 rows, in sub-steps
constexpr int LAG_SUB = 80;            // most dead time Lag adds, 20 rows, in sub-steps
constexpr int TAU_MIN8 = 128;          // the small lags at Order 0, 0.5 row, Q8
constexpr int TAU_MAX8 = 2560;         // the small lags at Order 1, 10 rows, Q8
constexpr int32_t AF = 43691;          // derivative smoothing, 1/1.5 rows, Q16
constexpr int32_t KI_MAX = 5243;       // integral gain a row at Integral 1, 0.08, Q16
constexpr int32_t KD_STEP = 2458;      // derivative time per 1/64 of Damping, Q16
constexpr int32_t LMAX = 13421773;     // the setpoint stays within 0.8
constexpr int32_t SEA_B = 20480;       // the sea's two smoothing lags, 3.2 rows each, Q16
constexpr int32_t SEA_A = 196608;      // the sea's strength, 3, Q16

// knobs, opening where the Lab opens them
float integral = 0.0f;
float damping = 2.0f;
float lag = 0.0f;
float order = 0.06f;

int32_t KP[W];             // the ladder of gains, Q16
uint8_t MAG[1024];         // error magnitude to a colour step 0..63
uint8_t COL[1024 * 3];     // a cell's colour: bits 7..9 pallor, bits 0..6 the step + 64
uint16_t* wf = nullptr;    // the waterfall, 128 rows of 64 cells, from PFMem

bool primed = false;
int32_t acc = 0;
int32_t row = 0;
int head = 0;
// setpoint and load
int32_t r = 0, rFrom = 0, rTo = 0, load = 0;
// the sea: a random push every row through two short lags
int32_t w1 = 0, w2 = 0;
int rampLen = 0, rampPos = 0, nextEv = 0, loadNext = 0, loadLeft = 0;
// knobs as integers
int32_t ki = 0, kd = 0, a2 = 32768;
int delaySub = CD_SUB;
// loops
int32_t x1[W], x2[W], x3[W], integ[W], yp[W], df[W];
int32_t ey[W];             // this row's errors
uint8_t cl[W];             // this row's pallor, 0 unclamped, 1..7 clamped and how hard
int16_t ring[W * RING];

inline uint32_t rnd32() { return esp_random(); }
// a draw scaled to 0..n-1
inline int32_t pick(uint32_t n) { return (int32_t)(((uint64_t)rnd32() * n) >> 32); }
// a times b over 2^16, floored
inline int32_t mulq(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * (int64_t)b) >> 16); }

// a new level from v: a jump of 0.3 to 1.2 or a small step of 0.06 to 0.2, turned back at the bounds
inline int32_t level(int32_t v, bool small) {
  const uint32_t up = rnd32() >> 31;
  const int32_t size = small ? 1006633 + pick(2348810u) : 5033165 + pick(15099494u);
  int32_t nv = up ? v + size : v - size;
  if (nv > LMAX || nv < -LMAX) nv = up ? v - size : v + size;
  return nv > LMAX ? LMAX : nv < -LMAX ? -LMAX : nv;
}

// the setpoint and the load for the coming row
inline void drive() {
  if (--nextEv <= 0) {
    const uint32_t kind = rnd32() >> 24;
    rFrom = r;
    rTo = level(r, kind >= 40 && kind < 104);
    rampLen = kind < 40 ? 30 + pick(61) : 0;
    rampPos = 0;
    if (!rampLen) r = rTo;
    nextEv = 24 + pick(49);
  }
  if (rampLen) {
    rampPos++;
    r = rFrom + mulq(rTo - rFrom, (rampPos * 65536) / rampLen);
    if (rampPos >= rampLen) rampLen = 0;
  }
  if (loadLeft > 0) {
    if (--loadLeft == 0) load = 0;
  } else if (--loadNext <= 0) {
    const uint32_t up = rnd32() >> 31;
    const int32_t amp = 2516582 + pick(4194304u);
    load = up ? amp : -amp;
    loadLeft = 6 + pick(19);
    loadNext = 75 + pick(226);
  }
}

// one row: every controller reads its output and acts, then the plants run four sub-steps
void step() {
  drive();
  // the sea: one draw between -1 and 1, smoothed twice, pushing on every plant's input with the load
  const int32_t x = (int32_t)(rnd32() >> 7) - 16777216;
  w1 += mulq(x - w1, SEA_B);
  w2 += mulq(w1 - w2, SEA_B);
  const int32_t push = load + mulq(w2, SEA_A);
  const int32_t n = row;
  const int slot = n & (RING - 1);
  uint16_t* out = wf + head * W;
  for (int c = 0; c < W; c++) {
    const int32_t y = x3[c];
    const int32_t e = r - y;
    df[c] += mulq(y - yp[c] - df[c], AF);
    yp[c] = y;
    int32_t u = mulq(KP[c], e) + integ[c] - mulq(kd, df[c]);
    int clip = 0;
    // how far past the limit the command asks, in eighths of 1.0
    int32_t over = 0;
    if (u > U_MAX) {
      over = (u - U_MAX) >> 21;
      u = U_MAX;
      clip = 1;
    } else if (u < -U_MAX) {
      over = (-U_MAX - u) >> 21;
      u = -U_MAX;
      clip = -1;
    }
    if (!(clip > 0 && e > 0) && !(clip < 0 && e < 0)) {
      const int32_t i = integ[c] + mulq(ki, e);
      integ[c] = i > U_MAX ? U_MAX : i < -U_MAX ? -U_MAX : i;
    }
    ring[c * RING + slot] = (int16_t)(u >> 10);

    // the error, under the setpoint negative
    ey[c] = y - r;
    cl[c] = (uint8_t)(clip ? (over > 6 ? 7 : over + 1) : 0);

    int32_t p1 = x1[c], p2 = x2[c], p3 = x3[c];
    const int16_t* rb = ring + c * RING;
    for (int s = 0; s < SUB; s++) {
      const int src = ((n * SUB + s - delaySub) >> 2) & (RING - 1);
      const int32_t v = (int32_t)rb[src] * 1024 + push;
      p1 += mulq(2 * v - p1, A1);
      p2 += mulq(p1 - p2, a2);
      p3 += mulq(p2 - p3, a2);
    }
    x1[c] = p1;
    x2[c] = p2;
    x3[c] = p3;
  }
  // the row: each loop's error and its pallor mixed 1:4:6:4:1 with two neighbours on each
  // side, so a loop that falls out of step with its neighbours cannot draw a 1 LED line
  for (int c = 0; c < W; c++) {
    const int a = c > 0 ? c - 1 : 0, b = c < W - 1 ? c + 1 : W - 1;
    const int aa = c > 1 ? c - 2 : 0, bb = c < W - 2 ? c + 2 : W - 1;
    const int32_t e = (ey[aa] + 4 * ey[a] + 6 * ey[c] + 4 * ey[b] + ey[bb]) >> 4;
    int ae = (e < 0 ? -e : e) >> 14;
    ae = ae > 1023 ? 1023 : ae;
    const int m = MAG[ae];
    const int pale = (cl[aa] + 4 * cl[a] + 6 * cl[c] + 4 * cl[b] + cl[bb] + 8) >> 4;
    out[c] = (uint16_t)((pale << 7) | (e < 0 ? 64 - m : 64 + m));
  }
  row = n + 1;
  head = (head + 1) & (H - 1);
}

inline int knobQ(float v, float lo, float hi, float q) {
  const float k = v < lo ? lo : v > hi ? hi : v;
  return PFMath::ifloor(k * q + 0.5f);
}

void setup() {
  // the ladder: gain 0.25 at the left, 6.8 per cent more each column, 16 at the right
  KP[0] = 16384;
  for (int c = 1; c < W; c++) KP[c] = (int32_t)(((int64_t)KP[c - 1] * 70008) >> 16);

  // error magnitude, 1/1024 to 1.0, to a colour step: two parts straight, one part square root
  for (int i = 0; i < 1024; i++) {
    const int nn = (3969 * i) / 1023;
    int s = 0;
    while ((s + 1) * (s + 1) <= nn) s++;
    MAG[i] = (uint8_t)((2 * ((63 * i) / 1023) + s + 1) / 3);
  }

  // slate at the setpoint, teal to cyan under it, crimson to orange to amber over it, washed pale when clamped
  static const int SLATE[3] = {9, 11, 15};
  static const int UNDER[3][3] = {{0, 46, 58}, {0, 150, 158}, {100, 238, 232}};
  static const int OVER[3][3] = {{92, 12, 30}, {226, 70, 24}, {255, 178, 50}};
  static const int PALE_U[3] = {200, 255, 250}, PALE_O[3] = {255, 238, 200};
  static const int AT[4] = {0, 20, 42, 63};
  for (int idx = 0; idx < 1024; idx++) {
    const int pale = idx >> 7;
    const int q = (idx & 127) - 64;
    const int m = q < 0 ? -q : q;
    const int (*ramp)[3] = q < 0 ? UNDER : OVER;
    int k = 0;
    while (k < 2 && m > AT[k + 1]) k++;
    const int* lo = k == 0 ? SLATE : ramp[k - 1];
    const int* hi = ramp[k];
    const int t = ((m - AT[k]) * 256) / (AT[k + 1] - AT[k]);
    for (int c = 0; c < 3; c++) {
      int v = lo[c] + (((hi[c] - lo[c]) * t) >> 8);
      const int p = q < 0 ? PALE_U[c] : PALE_O[c];
      v += ((p - v) * pale * 18) >> 8;
      COL[idx * 3 + c] = (uint8_t)v;
    }
  }

  wf = (uint16_t*)PFMem::alloc(W * H * 2);
  if (wf)
    for (int i = 0; i < W * H; i++) wf[i] = 64;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &integral, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &damping, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lag, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &order, 0.0f, 1.0f, 1.0f / 48.0f);
  const int iq = knobQ(integral, 0.0f, 1.0f, 256.0f);
  const int dq = knobQ(damping, 0.0f, 4.0f, 64.0f);
  const int lq = knobQ(lag, 0.0f, 1.0f, 256.0f);
  const int oq = knobQ(order, 0.0f, 1.0f, 256.0f);
  ki = (iq * iq * KI_MAX) >> 16;
  kd = dq * KD_STEP;
  delaySub = CD_SUB + ((lq * LAG_SUB) >> 8);
  a2 = 4194304 / (TAU_MIN8 + ((oq * oq * (TAU_MAX8 - TAU_MIN8)) >> 16));

  if (!primed && wf) {
    primed = true;
    r = level(0, false);
    nextEv = 24 + pick(49);
    loadNext = 75 + pick(226);
    for (int i = 0; i < PRIME; i++) step();
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us > 400000 ? 400000 : us;
  acc += us;
  while (acc >= ROW_US && wf) {
    acc -= ROW_US;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!wf) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const uint16_t* src = wf + ((head + y) & (H - 1)) * W;
    for (int x = 0; x < FRAME_W; x++) {
      const int k = src[x] * 3;
      PFCanvas::setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace GainLadder
