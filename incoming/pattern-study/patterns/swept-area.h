// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Swept Area
// Author:  patternflow-lab
// Lineage: original, pattern round 777, sheet 779; the pivot move used to stir models of polymer chains, one joint turned and everything beyond it carried round (M. Lal, 1969; N. Madras and A. D. Sokal, 1988), on a chain whose joints may each stand in two ways only; and long exposure photographs of a moving lamp
// Twin:    incoming/pattern-study/patterns/swept-area.js (the JavaScript is the source of truth)
//
// The device's copy of Swept Area, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No picture is kept from one frame to the next. What is kept is the
// last forty stretches of time, how the joints stood and how the knobs did,
// and every sheet is laid down again from them, so a turned knob changes what
// was left behind as well. A swing is twelve steps, a step is up to nine
// sheets with four corners, or twenty seven where the corners are round, and
// a sheet goes down a row at a time. To halve that the two lights take turns,
// one afresh in each frame, and the other only gets the part of the swing
// that is new.
//
// Only the knobs are floats, and libm is never called. The two lights are
// 16 KB as bytes, and the tables and what is remembered are under 7 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SweptArea {
const char* NAME = "Swept Area";
const char* const KNOB_LABELS[4] = {"Bend", "Rods", "Stay", "Near"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, RODS = 9, ENDS = 3 * RODS + 1, KEPT = 40, TICK = 16667;  // nine rods, the most points a line can have, how many stretches of time are remembered, and sixty steps a second for the knobs
constexpr int32_t SLOT = 620000, SWING = 450, OVER_ = 900, HAND = 120000;  // the beat: eight places of so many millionths of a second, the ones with a swing in them, how many thousandths a swing takes, and the one a tap asks for, and how long the hand moves the line before what it went over is put down
constexpr uint8_t SCORE[8] = {1, 0, 1, 1, 0, 1, 1, 0};
constexpr int32_t EASE[25] = {0, 58, 117, 178, 242, 307, 375, 445, 518, 594, 674, 757, 845, 938, 1037, 1142, 1256, 1380, 1516, 1668, 1842, 2048, 2307, 2676, 4096};  // when a swing has done each twenty-fourth of its way, 4096 for all of its time, fast at first and slow at the end
constexpr int32_t BEND[4] = {1820, 10194, 13600, 16384}, LONG_[4] = {256, 256, 290, 330}, BRIEF[4] = {230, 230, 200, 160}, BEYOND = 38400;  // K1's, how far a joint is bent, 65536 to a turn, how long the line is, and for how much less a swing is seen where there is a lot of it, of 256, and how far the two ends run on out of the panel, 256 to an LED
constexpr int32_t LENS[5][RODS] = {{216, 66, 26, 11, 6, 3, 1, 1, 0}, {120, 50, 54, 28, 34, 14, 14, 7, 9}, {45, 25, 41, 31, 50, 29, 40, 25, 43}, {45, 25, 41, 31, 50, 29, 40, 25, 43}, {45, 25, 41, 31, 50, 29, 40, 25, 43}};  // K2's, how many LEDs long each rod is, how much of a rod goes into its corners, how much farther a joint is bent for that, of 256, for how much less a swing is seen, and as far as a joint is ever bent
constexpr int32_t ROUND[5] = {0, 0, 0, 110, 190}, CURL[5] = {256, 256, 256, 320, 430}, BUSY[5] = {230, 230, 230, 190, 124}, SHUT = 16800;
constexpr int32_t LIFE[5] = {1600, 2300, 3300, 4600, 5200}, HOLD[5] = {256, 270, 300, 360, 1100};  // K3's, how many thousandths of a second a swing is seen for, and how long it keeps its light before it fades, 256 for not at all
constexpr int32_t SCALE[5] = {84, 160, 256, 370, 580}, DEEP = 44;  // K4's, how near the line is, 256 for as it opens, and how fast what was left goes back into the panel, 256 for as deep in 1024 thousandths of a second as makes it half as large
constexpr int32_t REST = 40, THREAD = 8, DWELL = 24576, NEAR_ = 90, FAINT = 2048, MOST = 12000, EVEN[2] = {5200, -3600}, THIN = 150, RUSH = 220;  // how much light a pose the line has rested in gets, and one it went through, how much a sheet gets for the time it took, how slow is as slow as it matters, the least and the most a sheet can get, how much closer the two are where K1 is far up, and how much a swing dims while K2 is turned and while a knob is far from where the hand has put it, of 256
constexpr int32_t BLINK = 20, BLUR = 70000, BARE = 44, HOT = 320, FALL = 1536, COOL = 150, THICK = 90, EDGE = 120, LOST = 50;  // the line: how many thousandths back it is seen to be quick by, how much light that leaves it, and at least, how white it is by the joint that turned, how much of that it loses for an LED away, 256 for one, how much as it rests, from how white it is two LEDs thick or three, and how bright it is where it is not white
constexpr int32_t INK[2][15] = {{0, 0, 0, 44, 4, 36, 190, 20, 110, 255, 140, 180, 255, 245, 245}, {0, 0, 0, 34, 18, 0, 205, 120, 8, 255, 212, 96, 255, 250, 225}};  // the two lights, one for each way a rod turns, from none to the most, and the line where it is white
constexpr uint8_t CORE[3] = {255, 250, 240};
constexpr int32_t LOW_[4] = {-256, 0, -768, -256}, HIGH_[4] = {512, 1024, 256, 256}, FAST[4] = {7, 8, 8, 3};

float bendK = 0.0f, rodsK = 2.0f, stayK = 0.0f, nearK = 0.06f;  // where the Lab opens them

struct Time { int32_t from, to, rot, back, hue, a0, a1, b0, b1, age, lasts; };  // a stretch of time, as it is remembered
static Time kept[KEPT];
static uint8_t lit[2][N_];
static uint32_t ink[2][256];  // ten bits a colour, so that two can be added in one go
static int32_t sine[256], rod[RODS], X_[2][ENDS], Y_[2][ENDS], glow[ENDS], heat[ENDS], k_[4], wait_[2];
static int32_t bend_ = 0, round_ = 0, scale_ = 256, calm_ = 0, rush_ = 0, joints_ = 0, rot_ = 0, hue_ = 0, pin_ = -1, since_ = 0, last_ = 0, before_ = 0, slot_ = 0, us_ = 0, tick_ = 0, moved_ = 0, seen_ = 0;
static uint32_t seed_ = 0;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t a) { return a < 0 ? -a : a; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at, int32_t bits) {
  const int32_t i = least(M - 2, at >> bits);
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits);
}
static inline int32_t wave(int32_t a) {  // 16384 for one
  const int32_t i = (a >> 8) & 255, z = sine[i];
  return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8);
}
static int32_t dice() { return (int32_t)((seed_ = seed_ * 1664525u + 1013904223u) >> 16); }
static int32_t highest(int32_t v) { int32_t n = 0; while (v >> (n + 1)) n++; return n; }

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t v = 0, left = 65536; v < 256; v++) {  // light that is added up tends to a most and never gets there
    const int32_t at = least(1023, ((65536 - left) * 1075) >> 16), j = at >> 8, f = at & 255;
    for (int32_t l = 0; l < 2; l++) {
      ink[l][v] = 0;
      for (int32_t z = 0; z < 3; z++) ink[l][v] = ink[l][v] << 10 | (uint32_t)((INK[l][j * 3 + z] * (256 - f) + INK[l][j * 3 + 3 + z] * f) >> 8);
    }
    left -= (int32_t)(((int64_t)left * 1016) >> 16);
  }
  memset(kept, 0, sizeof kept), memset(k_, 0, sizeof k_), memset(lit, 0, sizeof lit);
  hue_ = 0, pin_ = -1, since_ = 0, last_ = 0, before_ = 0, slot_ = 0, us_ = 0, tick_ = 0, moved_ = 0, seen_ = 0, scale_ = 256, calm_ = 0, rush_ = 0, wait_[0] = 1000000, wait_[1] = 1000000, first = true, ask = false;
  seed_ = esp_random();
  joints_ = dice() & 510, rot_ = dice();  // every joint is bent one way or the other
  for (Time& t : kept) t.age = 99000000;
}

// How the rods lie for these two knobs
static void lie(int32_t bend, int32_t rods) {
  const int32_t i = least(3, rods >> 8), f = rods - (i << 8), longer = pick(LONG_, bend + 256, 8);
  bend_ = least(SHUT, (pick(BEND, bend + 256, 8) * pick(CURL, rods, 8)) >> 8), round_ = pick(ROUND, rods, 8);
  for (int32_t r = 0; r < RODS; r++) rod[r] = ((LENS[i][r] * (256 - f) + LENS[i + 1][r] * f) * longer) >> 8;
}

// The line `e` of 4096 of the way from the one set of joints to the other, `ago` thousandths of a second ago, with its middle in the middle of the panel
static void pose(int32_t from, int32_t to, int32_t rot, int32_t e, int32_t w, int32_t ago, int32_t parts) {
  int32_t* const X = X_[w];
  int32_t* const Y = Y_[w];
  int32_t n = 1, x = 0, y = 0, h = rot, mx = 0, my = 0, all = 0, t = 0;
  X[0] = 0, Y[0] = 0;
  const auto go = [&](int32_t l, int32_t a) {
    const int32_t x0 = x, y0 = y, q = l >> 6;
    x += (wave(a + 16384) * l) >> 14, y += (wave(a) * l) >> 14;
    mx += ((x0 + x) >> 3) * q, my += ((y0 + y) >> 3) * q, all += q, X[n] = x, Y[n++] = y;
  };
  for (int32_t r = 0; r < RODS; r++) {
    int32_t next = 0;
    if (r < RODS - 1) { const int32_t a = ((from >> (r + 1)) & 1) * 2 - 1, b = ((to >> (r + 1)) & 1) * 2 - 1; next = ((a * 4096 + (b - a) * e) * bend_) >> 12; }
    h += t;
    if (parts == 1) go(rod[r], h);
    else { const int32_t f = (rod[r] * round_) >> 9; go(f, h - (t >> 2)), go(rod[r] - 2 * f, h), go(f, h + (next >> 2)); }
    t = next;
  }
  mx = (mx / all) * 4, my = (my / all) * 4;
  const int32_t near = scale_ * 256 / (256 + ((DEEP * ago) >> 10));  // it has gone back a little since then
  for (int32_t i = 0; i < n; i++) X[i] = W_ * 128 + (((X[i] - mx) * near) >> 8), Y[i] = H_ * 128 + (((Y[i] - my) * near) >> 8);
  X[0] -= (wave(rot + 16384) * BEYOND) >> 14, Y[0] -= (wave(rot) * BEYOND) >> 14, X[n - 1] += (wave(h + 16384) * BEYOND) >> 14, Y[n - 1] += (wave(h) * BEYOND) >> 14;  // the two ends run on out of the panel
}
static int32_t count(int32_t v) { int32_t n = 0; for (; v; v >>= 1) n += v & 1; return n; }

// A stretch of time begins, and the one before it is over
static void begin(int32_t to, int32_t back, int32_t age, int32_t lasts) {
  memmove(kept + 1, kept, sizeof(Time) * (KEPT - 1));
  kept[0] = {joints_, to, rot_, back, hue_, k_[0], k_[1], k_[0], k_[1], age, lasts};
  joints_ = to, rot_ = (rot_ - back) & 65535, moved_ = 0, seen_ = 0;
}
// A swing begins: the joints go to `to`, and the two sides of the line share the turn so that its ends come to stand over one another
static void swing(int32_t to, int32_t age, int32_t lasts) {
  const int32_t D = 2 * (count(to & ~joints_) - count(joints_ & ~to));  // how far the far end turns against the near one, in bends
  scale_ = 256, lie(0, 512);  // whatever the knobs say, the choice is made for the line as it opens
  int32_t best = 128, cost = 1 << 30;
  for (int32_t z = 40; z <= 216; z += 16) {
    pose(to, to, rot_ - ((D * bend_ * z) >> 8), 0, 0, 0, 1);
    const int32_t dx = size(X_[0][RODS] - X_[0][0]), dy = size(Y_[0][RODS] - Y_[0][0]), c = size(2 * dx - dy) * 256 / (dx + dy + 1) + (size(z - 128) >> 1);
    if (c < cost) cost = c, best = z;
  }
  scale_ = pick(SCALE, k_[3] + 256, 7), lie(k_[0], k_[1]), hue_ = 0;
  for (int32_t r = 0, v = 0; r < RODS; r++) { if (r) v += ((to >> r) & 1) - ((joints_ >> r) & 1); if (512 * v > D * best) hue_ |= 1 << r; }
  const int32_t turned = joints_ ^ to;
  pin_ = turned & (turned - 1) ? -1 : highest(turned), since_ = age;
  begin(to, (D * bend_ * best) >> 8, age, lasts);
}
static void beat(int32_t age) {
  scale_ = 256, lie(0, 512), pose(joints_, joints_, rot_, 0, 0, 0, 1);
  int32_t j = 0, near = 1 << 30;
  for (int32_t i = 0; i < 4; i++) {  // of four joints, the one nearest the middle, and never one of the last two
    int32_t t = 1 + ((dice() * (RODS - 1)) >> 16);
    while (t == last_ || t == before_) t = 1 + (t % (RODS - 1));
    int32_t off = size(X_[0][t] - W_ * 128) + size(Y_[0][t] - H_ * 128);
    for (int32_t v = joints_ ^ (1 << t), r = 2, run = 1; r < RODS; r++) run = ((v >> r) & 1) == ((v >> (r - 1)) & 1) ? run + 1 : 1, off += run > 3 ? 40000 : 0;  // and not one that would close the line into a ring
    if (off < near) near = off, j = t;
  }
  before_ = last_, last_ = j;
  swing(joints_ ^ (1 << j), age, SWING);
}
// So much time goes by
static void pass(int32_t us) {
  for (Time& t : kept) t.age = least(99000000, t.age + us);
  Time& t = kept[0];
  since_ = least(99000000, since_ + us), t.b0 = k_[0], t.b1 = k_[1];
  if (t.lasts) { if (t.age >= t.lasts * 1000) begin(joints_, 0, t.age - t.lasts * 1000, 0); }
  else if (t.a0 != k_[0] || t.a1 != k_[1]) { moved_ += us; if (moved_ >= HAND) begin(joints_, 0, 0, 0); }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &rodsK, &stayK, &nearK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) {  // the last few beats have already been
    first = false;
    for (int32_t t = 0; t < 8; t++) beat(0), pass(450000), pass(450000);
    slot_ = 1, us_ = 420000;
  }
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  tick_ += us;
  while (tick_ >= TICK) {
    const int32_t lag = most(most(size(want[0] - k_[0]), size(want[1] - k_[1]) >> 1), most(size(want[2] - k_[2]) >> 1, size(want[3] - k_[3])));
    rush_ += clip(clip((lag - 30) * 5, 0, RUSH) - rush_, -2, 40);
    tick_ -= TICK, calm_ = clip(calm_ + (k_[0] != want[0] || k_[1] != want[1] || k_[3] != want[3] ? 32 : -4), 0, 256);
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); }
  }
  scale_ = pick(SCALE, k_[3] + 256, 7);
  pass(us);
  for (int32_t l = 0; l < 2; l++) wait_[l] = least(1000000, wait_[l] + us);
  if (input.btnPressed[0]) ask = true;
  us_ += us;
  if (us_ >= SLOT) {
    us_ -= SLOT, slot_ = (slot_ + 1) & 7;
    bool turned = false;
    for (int32_t i = 0; i < 4; i++) turned |= k_[i] != want[i];
    if ((SCORE[slot_] || turned) && !ask && !kept[0].lasts) beat(us_);
  }
  if (ask && !kept[0].lasts) ask = false, swing(joints_ ^ 510, 0, OVER_);
}

// Where the edge between two points crosses the middle of a row, the same whichever end it is told from
struct Edge { int32_t x, y, end, slope; };
static inline void edge(Edge& e, int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  if (y0 > y1) { const int32_t a = x0, b = y0; x0 = x1, y0 = y1, x1 = a, y1 = b; }
  e.x = x0, e.y = y0, e.end = y1, e.slope = y0 == y1 ? 0 : (x1 - x0) * 4096 / (y1 - y0);
}
// The ground one rod goes over in one step, from a-b to d-c, with so much light at the one end and so much at the other
static void sheet(uint8_t* const out, const int32_t* const qx, const int32_t* const qy, int32_t i0, int32_t i1) {
  if (most(i0, i1) < 256) return;
  const int32_t top = most(0, (least(least(qy[0], qy[1]), least(qy[2], qy[3])) + 127) >> 8), end = least(H_ - 1, (most(most(qy[0], qy[1]), most(qy[2], qy[3])) - 129) >> 8);
  if (top > end || most(most(qx[0], qx[1]), most(qx[2], qx[3])) < 128 || least(least(qx[0], qx[1]), least(qx[2], qx[3])) > W_ * 256) return;
  const int32_t dx = (qx[1] - qx[0]) >> 4, dy = (qy[1] - qy[0]) >> 4, far = (dx * dx + dy * dy) >> 4, lo = least(i0, i1), hi = most(i0, i1);
  const bool flat = far < 64 || hi - lo < 192;
  const int32_t gx = flat ? 0 : (i1 - i0) * dx / far, gy = flat ? 0 : (i1 - i0) * dy / far, v0 = flat ? (i0 + i1) >> 1 : i0;
  Edge es[4];
  for (int32_t e = 0; e < 4; e++) edge(es[e], qx[e], qy[e], qx[(e + 1) & 3], qy[(e + 1) & 3]);
  const auto run = [&](int32_t y, int32_t from, int32_t to) {
    const int32_t a = most(0, (from + 127) >> 8), b = least(W_ - 1, (to - 129) >> 8);
    if (a > b) return;
    uint8_t* p = out + y * W_ + a;
    uint8_t* const stop = out + y * W_ + b;
    if (flat) { for (const int32_t v = v0 >> 8; p <= stop; p++) *p = (uint8_t)least(255, *p + v); return; }
    int32_t v = v0 + ((gx * (a * 256 + 128 - qx[0])) >> 8) + ((gy * (y * 256 + 128 - qy[0])) >> 8);
    const int32_t last = v + gx * (b - a);
    if (least(v, last) >= lo && most(v, last) <= hi) for (; p <= stop; p++, v += gx) *p = (uint8_t)least(255, *p + (v >> 8));
    else for (; p <= stop; p++, v += gx) *p = (uint8_t)least(255, *p + (clip(v, lo, hi) >> 8));
  };
  for (int32_t y = top; y <= end;) {  // from one corner to the next the same edges are crossed, so a row more is an addition
    const int32_t Y = y * 256 + 128;
    int32_t c[4], x[4], s[4], n = 0, stop = end;
    for (int32_t e = 0; e < 4; e++) {
      if (es[e].y > Y) stop = least(stop, (es[e].y - 129) >> 8);
      else if (es[e].end > Y) stop = least(stop, (es[e].end - 129) >> 8), x[n] = es[e].x, c[n] = es[e].slope * (Y - es[e].y), s[n++] = es[e].end - es[e].y > 255 ? es[e].slope * 256 : 0;
    }
    if (n == 2) for (; y <= stop; y++, c[0] += s[0], c[1] += s[1]) {
      const int32_t a = x[0] + (c[0] >> 12), b = x[1] + (c[1] >> 12);
      if (a < b) run(y, a, b); else run(y, b, a);
    }
    else if (n == 4) for (; y <= stop; y++) {
      int32_t at[4];
      for (int32_t e = 0; e < 4; e++) {
        const int32_t v = x[e] + (c[e] >> 12);
        int32_t j = e;
        for (; j && at[j - 1] > v; j--) at[j] = at[j - 1];
        at[j] = v, c[e] += s[e];
      }
      run(y, at[0], at[1]), run(y, at[2], at[3]);
    }
    else y = stop + 1;
  }
}
// One rod as a wire, a light in every column of it or in every row, and how far along it that is, of 256
template <typename F> static void wire(int32_t x0, int32_t y0, int32_t x1, int32_t y1, F put) {
  const int32_t dx = x1 - x0, dy = y1 - y0;
  if (size(dx) >= size(dy)) {
    if (!dx) return;
    const int32_t m = dy * 4096 / dx, g = 1048576 / dx, a = most(0, (least(x0, x1) + 127) >> 8), b = least(W_ - 1, (most(x0, x1) - 129) >> 8);
    for (int32_t x = a; x <= b; x++) { const int32_t t = x * 256 + 128 - x0; put(x, (y0 + ((m * t) >> 12)) >> 8, (g * t) >> 12, false); }
  } else {
    const int32_t m = dx * 4096 / dy, g = 1048576 / dy, a = most(0, (least(y0, y1) + 127) >> 8), b = least(H_ - 1, (most(y0, y1) - 129) >> 8);
    for (int32_t y = a; y <= b; y++) { const int32_t t = y * 256 + 128 - y0; put((x0 + ((m * t) >> 12)) >> 8, y, (g * t) >> 12, true); }
  }
}
// The two lights on one LED, each colour no more than 255
static inline uint32_t both(uint8_t one, uint8_t two) {
  const uint32_t v = ink[0][one] + ink[1][two], over = (v >> 8) & 0x100401u;
  return v | ((over << 8) - over);
}
// How far a swing is so many thousandths of a second after it began, 4096 for all the way
static int32_t along(int32_t ms, int32_t lasts) { const int32_t m = 4096 - clip(ms, 0, lasts) * 4096 / lasts; return 4096 - ((((m * m) >> 12) * m) >> 12); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t life = (pick(LIFE, k_[2] + 768, 8) * least(pick(BRIEF, k_[0] + 256, 8), pick(BUSY, k_[1], 8))) >> 8;
  const int32_t hold = pick(HOLD, k_[2] + 768, 8), even = most(0, k_[0]) >> 1, faint = FAINT + ((EVEN[0] * even) >> 8), top = MOST + ((EVEN[1] * even) >> 8), ribs = (((THREAD * most(0, 256 - 3 * even) * (256 - calm_)) >> 12) * least(256, 128 + (k_[1] >> 2))) >> 8, dwell = (DWELL * scale_) >> 8;
  const int32_t turn = wait_[1] > wait_[0] ? 1 : 0, fresh = wait_[1 - turn] > 90000 ? 3 : 1 << turn;  // the two lights are drawn afresh by turns, and the one whose turn it is not only gets what is new
  for (int32_t l = 0; l < 2; l++) if ((fresh >> l) & 1) memset(lit[l], 0, N_), wait_[l] = 0;
  for (int32_t i = 0, next = 0; i < KEPT; i++) {  // from the last stretch of time back
    const Time& t = kept[i];
    const int32_t d0 = t.b0 - t.a0, d1 = t.b1 - t.a1, age = t.age / 1000, lasts = t.lasts;
    if (age >= life) break;
    const int32_t fade = least(256, ((life - age) * 256 / life * hold) >> 8), w = (fade * (fade + 96) / 352 * (256 - most(rush_, least(THIN, size(d1))))) >> 8, parts = most(t.a1, t.b1) > 512 ? 3 : 1, n = 1 + RODS * parts;
    const auto wires = [&](int32_t v, int32_t q, int32_t which) {
      if (v) for (int32_t p = 0; p < n - 1; p++) {
        const int32_t l = (t.hue >> (p / parts)) & 1;
        uint8_t* const out = lit[l];
        if ((which >> l) & 1) wire(X_[q][p], Y_[q][p], X_[q][p + 1], Y_[q][p + 1], [&](int32_t c, int32_t r, int32_t, bool) { if (c >= 0 && r >= 0 && c < W_ && r < H_) { uint8_t& o = out[r * W_ + c]; o = (uint8_t)least(255, o + v); } });
      }
    };
    const auto between = [&](int32_t took, int32_t a, int32_t b, int32_t which) {  // the ground between two poses, for the time it took
      for (int32_t p = 0; p < n; p++) {
        const int32_t dx = size(X_[b][p] - X_[a][p]), dy = size(Y_[b][p] - Y_[a][p]);
        glow[p] = (clip(dwell * took / (most(dx, dy) + ((least(dx, dy) * 3) >> 3) + NEAR_), faint, top) * w) >> 8;
      }
      for (int32_t p = 0; p < n - 1; p++) {
        const int32_t l = (t.hue >> (p / parts)) & 1;
        if (!((which >> l) & 1)) continue;
        const int32_t qx[4] = {X_[a][p], X_[a][p + 1], X_[b][p + 1], X_[b][p]}, qy[4] = {Y_[a][p], Y_[a][p + 1], Y_[b][p + 1], Y_[b][p]};
        sheet(lit[l], qx, qy, glow[p], glow[p + 1]);
      }
    };
    if (!lasts) {  // between two swings the line lies still, and only the hand moves it, but what it left goes on
      const int32_t rest = age - next;
      const bool hand = d0 || d1;
      if (rest > 0) {
        lie(t.a0, t.a1), pose(t.to, t.to, t.rot, 0, 0, age, parts);
        if (hand) wires((ribs * w) >> 12, 0, fresh), lie(t.b0, t.b1);
        pose(t.to, t.to, t.rot, 0, 1, next, parts), between((hand ? least(rest, d1 ? 60 : 240) : rest) * 4096 / SWING, 0, 1, fresh);
      }
      next = age;
      continue;
    }
    next = age;
    const int32_t done = along(i ? lasts : age, lasts), over = lasts == OVER_ ? 1 : 2;
    const auto at = [&](int32_t e, int32_t b, int32_t ago) {
      if (d0 || d1) { const int32_t f = done ? e * 4096 / done : 0; lie(t.a0 + ((d0 * f) >> 12), t.a1 + ((d1 * f) >> 12)); }
      pose(t.from, t.to, t.rot - ((t.back * e) >> 12), e, b, ago, parts);
    };
    const auto go = [&](int32_t was, int32_t ago, int32_t which) {  // the swing from there on
      int32_t a = 0;
      at(was, 0, ago);
      if (!was) wires((REST * w * w) >> 16, 0, which);
      for (int32_t q = over; q <= 24; q += over) {
        const int32_t start = (q - over) * 4096 / 24, whole = q * 4096 / 24, e = least(done, whole), f = most(start, was), b = 1 - a, all = EASE[q] - EASE[q - over];
        if (whole <= was) continue;
        if (e <= f) break;
        at(e, b, most(0, age - (((EASE[q - over] + all * (e - start) / (whole - start)) * lasts) >> 12)));
        between(all * (e - f) / (whole - start), a, b, which);
        if (e == whole && q < 24) wires((ribs * w) >> 12, b, which);
        a = b;
      }
    };
    lie(t.a0, t.a1), go(0, age, fresh);
    if (!i && fresh != 3) go(along(seen_, lasts), age - seen_, 3 - fresh);
  }
  const uint8_t *one = lit[0], *two = lit[1];
  for (int32_t r = 0; r < H_; r++) for (int32_t c = 0; c < W_; c++) {
    const uint32_t v = both(*one++, *two++);
    PFCanvas::setPixel(c, r, (uint8_t)(v >> 20), (uint8_t)(v >> 10), (uint8_t)v);
  }
  // The line itself, white by the joint that turned, and thinner and in the colour of what it leaves farther off
  const Time& t = kept[0];
  const int32_t now = seen_ = t.age / 1000, quick = t.lasts, parts = k_[1] > 512 ? 3 : 1, n = 1 + RODS * parts;
  const auto line = [&](int32_t e, int32_t q) { pose(t.from, t.to, t.rot - ((t.back * e) >> 12), e, q, 0, parts); };
  lie(k_[0], k_[1]), line(quick ? along(now, quick) : 0, 0);
  if (quick) line(along(now - BLINK, quick), 1);
  const int32_t wide = scale_ > 400 ? 3 : 2, pin = pin_ * parts, cool = clip((since_ / 1000 - SWING) >> 2, 0, COOL);
  for (int32_t p = 0; p < n; p++) {
    const int32_t dx = pin < 0 ? 0 : size(X_[0][p] - X_[0][pin]) >> 8, dy = pin < 0 ? 0 : size(Y_[0][p] - Y_[0][pin]) >> 8;
    glow[p] = quick ? clip(BLUR / (size(X_[1][p] - X_[0][p]) + size(Y_[1][p] - Y_[0][p]) + 1), BARE, 256) : 256;  // a rod that is quick is a blur
    heat[p] = (clip(HOT - (most(dx, dy) + ((least(dx, dy) * 3) >> 3)) * FALL / scale_ - cool, 0, 256) * glow[p]) >> 8;
  }
  for (int32_t p = 0; p < n - 1; p++) {
    const uint32_t edge = ink[(hue_ >> (p / parts)) & 1][EDGE];
    wire(X_[0][p], Y_[0][p], X_[0][p + 1], Y_[0][p + 1], [&](int32_t c, int32_t r, int32_t f, bool down) {
      const int32_t v = glow[p] + (((glow[p + 1] - glow[p]) * f) >> 8), hot = heat[p] + (((heat[p + 1] - heat[p]) * f) >> 8), seen = (v * least(256, hot + LOST)) >> 8;
      for (int32_t j = 0; j < (hot > THICK ? wide : 1); j++) {
        const int32_t x = down ? c - j : c, y = down ? r : r - j;
        if (x < 0 || y < 0 || x >= W_ || y >= H_) continue;
        const uint32_t under = both(lit[0][y * W_ + x], lit[1][y * W_ + x]);
        const auto mix = [&](int32_t z) {
          const int32_t u = (int32_t)(under >> (20 - 10 * z)) & 255, e = (int32_t)(edge >> (20 - 10 * z)) & 255, o = e + (((CORE[z] - e) * hot) >> 8);
          return (uint8_t)(u + (((most(u, o) - u) * seen) >> 8));
        };
        PFCanvas::setPixel(x, y, mix(0), mix(1), mix(2));
      }
    });
  }
  PFCanvas::present();
}
}  // namespace SweptArea
