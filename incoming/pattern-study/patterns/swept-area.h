// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Swept Area
// Author:  patternflow-lab
// Lineage: original, pattern round 777, sheet 779
// Twin:    incoming/pattern-study/patterns/swept-area.js (the JavaScript is the source of truth)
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
const char* const KNOB_LABELS[4] = {"Bend", "Rods", "Stay", "Drift"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, RODS = 9, ENDS = 3 * RODS + 1, KEPT = 9, TICK = 16667;
constexpr int32_t SLOT = 620000, SWING = 450, OVER_ = 900;
constexpr uint8_t SCORE[8] = {1, 0, 1, 1, 0, 1, 1, 0};
constexpr int32_t EASE[25] = {0, 58, 117, 178, 242, 307, 375, 445, 518, 594, 674, 757, 845, 938, 1037, 1142, 1256, 1380, 1516, 1668, 1842, 2048, 2307, 2676, 4096};
constexpr int32_t BEND[5] = {1820, 5461, 10194, 13300, 16384}, LONG_[5] = {256, 256, 256, 290, 330}, BRIEF[5] = {256, 256, 256, 200, 140}, BEYOND = 38400;
constexpr int32_t LENS[5][RODS] = {{216, 66, 26, 11, 6, 3, 1, 1, 0}, {120, 50, 54, 28, 34, 14, 14, 7, 9}, {45, 25, 41, 31, 50, 29, 40, 25, 43}, {45, 25, 41, 31, 50, 29, 40, 25, 43}, {45, 25, 41, 31, 50, 29, 40, 25, 43}};
constexpr int32_t ROUND[5] = {0, 0, 0, 110, 190}, CURL[5] = {256, 256, 256, 320, 430}, BUSY[5] = {256, 256, 256, 190, 100}, SHUT = 16800;
constexpr int32_t LIFE[5] = {1600, 2900, 4600, 4900, 5200}, HOLD[5] = {256, 290, 360, 560, 1000};
constexpr int32_t DRIFT[5] = {0, 0, 0, 4200, 8800}, TOWARD[2] = {-229, -115}, DEEP[5] = {520, 220, 44, 0, 0}, AWAY[5] = {164, 138, 230, 200, 240};
constexpr int32_t REST = 60, THREAD = 8, DWELL = 24576, NEAR_ = 90, FAINT = 2048, MOST = 13000, EVEN[2] = {5200, -3600}, BLINK = 20, BLUR = 70000, BARE = 44;
constexpr int32_t INK[2][15] = {{0, 0, 0, 44, 4, 36, 190, 20, 110, 255, 140, 180, 255, 245, 245}, {0, 0, 0, 34, 18, 0, 205, 120, 8, 255, 212, 96, 255, 250, 225}};
constexpr uint8_t CORE[3] = {255, 250, 240};
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256}, FAST[4] = {6, 12, 6, 5}, SHY[4] = {112, 30, 0, 36}, LEAST = 245;

float bendK = 0.0f, rodsK = 2.0f, stayK = 0.0f, driftK = 0.06f;  // where the Lab opens them

static uint8_t lit[2][N_];
static uint32_t ink[2][256];  // ten bits a colour, so that two can be added in one go
static int32_t sine[256], rod[RODS], X_[2][ENDS], Y_[2][ENDS], glow[ENDS], from_[KEPT], to_[KEPT], share_[KEPT], age_[KEPT], lasts_[KEPT], k_[4], wait_[2];
static int32_t bend_ = 0, round_ = 0, drift_ = 0, deep_ = 0, loose_ = 0, seen_ = 0, joints_ = 0, rot_ = 0, last_ = 0, before_ = 0, slot_ = 0, us_ = 0, tick_ = 0;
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

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t v = 0, left = 65536; v < 256; v++) {  // light that is added up tends to a most and never gets there
    const int32_t at = least(1023, ((65536 - left) * 1075) >> 16), j = at >> 8, f = at & 255;
    for (int32_t l = 0; l < 2; l++) { ink[l][v] = 0; for (int32_t z = 0; z < 3; z++) ink[l][v] = ink[l][v] << 10 | (uint32_t)((INK[l][j * 3 + z] * (256 - f) + INK[l][j * 3 + 3 + z] * f) >> 8); }
    left -= (int32_t)(((int64_t)left * 1016) >> 16);
  }
  memset(from_, 0, sizeof from_), memset(to_, 0, sizeof to_), memset(share_, 0, sizeof share_), memset(lasts_, 0, sizeof lasts_), memset(k_, 0, sizeof k_);
  last_ = 0, before_ = 0, slot_ = 0, us_ = 0, tick_ = 0, drift_ = 0, deep_ = 0, loose_ = 0, seen_ = 0, wait_[0] = 1000000, wait_[1] = 1000000, first = true, ask = false;
  seed_ = esp_random();
  joints_ = dice() & 510, rot_ = dice();  // every joint is bent one way or the other
  for (int32_t i = 0; i < KEPT; i++) age_[i] = 99000000;
}

// How the rods lie for these knobs
static void shape(int32_t bend, int32_t rods, int32_t longer) {
  bend_ = least(SHUT, (bend * pick(CURL, rods, 8)) >> 8), round_ = pick(ROUND, rods, 8);
  const int32_t i = least(3, rods >> 8), f = rods - (i << 8);
  for (int32_t r = 0; r < RODS; r++) rod[r] = ((LENS[i][r] * (256 - f) + LENS[i + 1][r] * f) * longer) >> 8;
}
static void shaped() { shape(pick(BEND, k_[0] + 256, 7), k_[1], pick(LONG_, k_[0] + 256, 7)); }

// The line `e` of 4096 of the way from the one set of joints to the other, with its middle in the middle of the panel. It gives back how many points it has
static int32_t pose(int32_t from, int32_t to, int32_t rot, int32_t e, int32_t w, int32_t ago) {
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
    if (!round_) go(rod[r], h);
    else { const int32_t f = (rod[r] * round_) >> 9; go(f, h - (t >> 2)), go(rod[r] - 2 * f, h), go(f, h + (next >> 2)); }
    t = next;
  }
  mx = (mx / all) * 4, my = (my / all) * 4;
  const int32_t gone = (drift_ * ago) >> 10, near = 65536 / (256 + ((deep_ * ago) >> 10)), cx = W_ * 128 + ((gone * TOWARD[0]) >> 8), cy = H_ * 128 + ((gone * TOWARD[1]) >> 8);  // since then it has gone this far, across or back
  X[0] -= (wave(rot + 16384) * BEYOND) >> 14, Y[0] -= (wave(rot) * BEYOND) >> 14, X[n - 1] += (wave(h + 16384) * BEYOND) >> 14, Y[n - 1] += (wave(h) * BEYOND) >> 14;  // the two ends run on out of the panel
  for (int32_t i = 0; i < n; i++) X[i] = cx + (((X[i] - mx) * near) >> 8), Y[i] = cy + (((Y[i] - my) * near) >> 8);
  return n;
}
static int32_t count(int32_t v) { int32_t n = 0; for (; v; v >>= 1) n += v & 1; return n; }
static int32_t spun(int32_t from, int32_t to) { return 2 * (count(to & ~from) - count(from & ~to)); }  // how far a swing turns the far end against the near one, in bends

// A swing begins: the joints go to `to`, and the two sides of the line share the turn so that its ends come to stand over one another
static void swing(int32_t to, int32_t age, int32_t lasts) {
  const int32_t bend = bend_, D = spun(joints_, to);
  shape(BEND[2], 512, 256);  // whatever the knobs say, the choice is made for the line as it opens
  int32_t best = 128, cost = 1 << 30;
  for (int32_t z = 40; z <= 216; z += 16) {
    const int32_t n = pose(to, to, rot_ - ((D * bend_ * z) >> 8), 0, 0, 0), dx = size(X_[0][n - 1] - X_[0][0]), dy = size(Y_[0][n - 1] - Y_[0][0]), c = size(2 * dx - dy) * 256 / (dx + dy + 1) + (size(z - 128) >> 1);
    if (c < cost) cost = c, best = z;
  }
  shaped();
  for (int32_t i = KEPT - 1; i; i--) from_[i] = from_[i - 1], to_[i] = to_[i - 1], share_[i] = share_[i - 1], age_[i] = age_[i - 1], lasts_[i] = lasts_[i - 1];
  from_[0] = joints_, to_[0] = to, share_[0] = best, age_[0] = age, lasts_[0] = lasts, seen_ = 0;
  joints_ = to, rot_ = (rot_ - ((D * bend * best) >> 8)) & 65535;
}
static void beat(int32_t age) {
  shape(BEND[2], 512, 256), pose(joints_, joints_, rot_, 0, 0, 0);
  int32_t j = 0, near = 1 << 30;
  for (int32_t i = 0; i < 3; i++) {  // of three joints, the one nearest the middle, and never one of the last two
    int32_t t = 1 + ((dice() * (RODS - 1)) >> 16);
    while (t == last_ || t == before_) t = 1 + (t % (RODS - 1));
    int32_t off = size(X_[0][t] - W_ * 128) + size(Y_[0][t] - H_ * 128);
    for (int32_t v = joints_ ^ (1 << t), q = 2, run = 1; q < RODS; q++) run = ((v >> q) & 1) == ((v >> (q - 1)) & 1) ? run + 1 : 1, off += run > 3 ? 40000 : 0;  // and not one that would close the line into a ring
    if (off < near) near = off, j = t;
  }
  shaped();
  before_ = last_, last_ = j;
  swing(joints_ ^ (1 << j), age, SWING);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &rodsK, &stayK, &driftK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) {  // the last few beats have already been
    first = false, shaped();
    for (int32_t t = 9; t >= 0; t--) { for (int32_t i = 0; i < KEPT; i++) age_[i] += 900000; beat(0); }
    for (int32_t i = 0; i < KEPT; i++) age_[i] += 300000;
    slot_ = 1, us_ = 420000;
  }
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  tick_ += us;
  while (tick_ >= TICK) {
    tick_ -= TICK;
    int32_t hand = 0;
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6, go = clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); k_[i] += go, hand += size(go) * SHY[i]; }
    hand = least(LEAST, hand) * 16, loose_ += (hand - loose_) >> (hand > loose_ ? 3 : 5);  // while a hand turns a knob that moves all of them, what the swings left steps back and the line stands out
  }
  shaped(), drift_ = pick(DRIFT, k_[3] + 256, 7), deep_ = pick(DEEP, k_[3] + 256, 7);
  for (int32_t i = 0; i < KEPT; i++) age_[i] = least(99000000, age_[i] + us);
  for (int32_t l = 0; l < 2; l++) wait_[l] = least(1000000, wait_[l] + us);
  if (input.btnPressed[0]) ask = true;
  us_ += us;
  if (us_ >= SLOT) {
    us_ -= SLOT, slot_ = (slot_ + 1) & 7;
    if (SCORE[slot_] && !ask && age_[0] >= lasts_[0] * 1000) beat(us_);
  }
  if (ask && age_[0] >= lasts_[0] * 1000) ask = false, swing(joints_ ^ 510, 0, OVER_);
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
      else if (es[e].end > Y) stop = least(stop, (es[e].end - 129) >> 8), x[n] = es[e].x, c[n] = es[e].slope * (Y - es[e].y), s[n++] = es[e].slope * 256;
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
// One rod as a wire, a light in every column of it or in every row, so bright at the one end and so bright at the other
template <typename F> static void wire(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t v0, int32_t v1, F put) {
  const int32_t dx = x1 - x0, dy = y1 - y0;
  if (size(dx) >= size(dy)) {
    if (!dx) return;
    const int32_t m = dy * 4096 / dx, g = (v1 - v0) * 65536 / dx, a = most(0, (least(x0, x1) + 127) >> 8), b = least(W_ - 1, (most(x0, x1) - 129) >> 8);
    for (int32_t x = a; x <= b; x++) { const int32_t t = x * 256 + 128 - x0; put(x, (y0 + ((m * t) >> 12)) >> 8, v0 + ((g * (t >> 4)) >> 12), false); }
  } else {
    const int32_t m = dx * 4096 / dy, g = (v1 - v0) * 65536 / dy, a = most(0, (least(y0, y1) + 127) >> 8), b = least(H_ - 1, (most(y0, y1) - 129) >> 8);
    for (int32_t y = a; y <= b; y++) { const int32_t t = y * 256 + 128 - y0; put((x0 + ((m * t) >> 12)) >> 8, y, v0 + ((g * (t >> 4)) >> 12), true); }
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
  const int32_t life = (pick(LIFE, k_[2] + 256, 7) * least(least(pick(BRIEF, k_[0] + 256, 7), pick(BUSY, k_[1], 8)), pick(AWAY, k_[3] + 256, 7))) >> 8, bend = bend_, parts = round_ ? 3 : 1;
  const int32_t hold = pick(HOLD, k_[2] + 256, 7), even = least(256, size(k_[3]) + most(0, k_[0])), faint = FAINT + ((EVEN[0] * even) >> 8), top = MOST + ((EVEN[1] * even) >> 8), ribs = (THREAD * (256 - even)) >> 4;
  const int32_t turn = wait_[1] > wait_[0] ? 1 : 0, fresh = wait_[1 - turn] > 90000 || drift_ > 2500 || deep_ > 100 ? 3 : 1 << turn;  // the two lights are drawn afresh by turns, and the one whose turn it is not only gets what is new
  for (int32_t l = 0; l < 2; l++) if ((fresh >> l) & 1) memset(lit[l], 0, N_), wait_[l] = 0;
  for (int32_t i = 0, rot = rot_, next = 0; i < KEPT; i++) {  // from the last swing back, each from how the line lay before it
    const int32_t D = spun(from_[i], to_[i]), age = age_[i] / 1000, lasts = lasts_[i], back = (D * bend * share_[i]) >> 8, start = rot + back;
    rot = start;
    if (age >= life) break;
    const int32_t fade = least(256, ((life - age) * 256 / life * hold) >> 8), w = (fade * (fade + 96) / 352 * (4096 - loose_)) >> 12, over = lasts == OVER_ ? 1 : 2;
    const int32_t done = along(i ? lasts : age, lasts), n = 1 + RODS * parts;
    int32_t side[RODS];
    for (int32_t r = 0, v = 0; r < RODS; r++) { if (r) v += ((to_[i] >> r) & 1) - ((from_[i] >> r) & 1); side[r] = 512 * v > D * share_[i] ? 1 : 0; }
    const auto wires = [&](int32_t v, int32_t q, int32_t which) {
      if (v) for (int32_t p = 0; p < n - 1; p++) {
        const int32_t l = side[p / parts];
        uint8_t* const out = lit[l];
        if ((which >> l) & 1) wire(X_[q][p], Y_[q][p], X_[q][p + 1], Y_[q][p + 1], 0, 0, [&](int32_t c, int32_t r, int32_t, bool) { if (c >= 0 && r >= 0 && c < W_ && r < H_) { uint8_t& o = out[r * W_ + c]; o = (uint8_t)least(255, o + v); } });
      }
    };
    const auto between = [&](int32_t took, int32_t a, int32_t b, int32_t which) {  // the ground between two poses, for the time it took
      for (int32_t p = 0; p < n; p++) {
        const int32_t dx = size(X_[b][p] - X_[a][p]), dy = size(Y_[b][p] - Y_[a][p]);
        glow[p] = (clip(DWELL * took / (most(dx, dy) + ((least(dx, dy) * 3) >> 3) + NEAR_), faint, top) * w) >> 8;
      }
      for (int32_t p = 0; p < n - 1; p++) {
        const int32_t l = side[p / parts];
        if (!((which >> l) & 1)) continue;
        const int32_t qx[4] = {X_[a][p], X_[a][p + 1], X_[b][p + 1], X_[b][p]}, qy[4] = {Y_[a][p], Y_[a][p + 1], Y_[b][p + 1], Y_[b][p]};
        sheet(lit[l], qx, qy, glow[p], glow[p + 1]);
      }
    };
    const auto go = [&](int32_t was, int32_t ago, int32_t which) {  // the swing from there on, and it gives back which of the two the last pose is in
      int32_t a = 0;
      pose(from_[i], to_[i], start - ((back * was) >> 12), was, 0, ago);
      if (!was) wires((REST * w) >> 8, 0, which);
      for (int32_t q = over; q <= 24; q += over) {
        const int32_t from = (q - over) * 4096 / 24, whole = q * 4096 / 24, e = least(done, whole), f = most(from, was), b = 1 - a, all = EASE[q] - EASE[q - over];
        if (whole <= was) continue;
        if (e <= f) break;
        pose(from_[i], to_[i], start - ((back * e) >> 12), e, b, most(0, age - (((EASE[q - over] + all * (e - from) / (whole - from)) * lasts) >> 12)));
        between(all * (e - f) / (whole - from), a, b, which);
        if (e == whole && q < 24) wires((ribs * w) >> 12, b, which);
        a = b;
      }
      return a;
    };
    const int32_t a = go(0, age, fresh), rest = age - lasts - next;  // and then it lay still until the next one, and what it left went on
    if ((drift_ || deep_) && rest > 0) pose(to_[i], to_[i], start - back, 0, 1 - a, next), between(rest * 4096 / 450, a, 1 - a, fresh);
    if (!i && fresh != 3) go(along(seen_, lasts), age - seen_, 3 - fresh);
    next = age;
  }
  const uint8_t *one = lit[0], *two = lit[1];
  for (int32_t r = 0; r < H_; r++) for (int32_t c = 0; c < W_; c++) {
    const uint32_t v = both(*one++, *two++);
    PFCanvas::setPixel(c, r, (uint8_t)(v >> 20), (uint8_t)(v >> 10), (uint8_t)v);
  }
  seen_ = age_[0] / 1000;
  const int32_t now = age_[0] / 1000, back = (spun(from_[0], to_[0]) * bend * share_[0]) >> 8;
  const auto line = [&](int32_t e, int32_t q) { return pose(from_[0], to_[0], rot_ + back - ((back * e) >> 12), e, q, 0); };
  const int32_t n = line(along(now, lasts_[0]), 0);
  const bool fast = now < lasts_[0] + BLINK;
  if (fast) line(along(now - BLINK, lasts_[0]), 1);
  for (int32_t p = 0; p < n; p++) glow[p] = fast ? clip(BLUR / (size(X_[1][p] - X_[0][p]) + size(Y_[1][p] - Y_[0][p]) + 1), BARE, 256) : 256;  // a rod that is quick is a blur
  const auto put = [](int32_t c, int32_t r, int32_t v, bool down) {
    for (int32_t t = 0; t < 2; t++) {
      const int32_t x = down ? c - t : c, y = down ? r : r - t;
      if (x < 0 || y < 0 || x >= W_ || y >= H_) continue;
      const uint32_t under = both(lit[0][y * W_ + x], lit[1][y * W_ + x]);
      const auto mix = [&](int32_t z) { const int32_t o = (int32_t)(under >> (20 - 10 * z)) & 255; return (uint8_t)(o + (((((CORE[z] * (z ? 128 + (v >> 1) : 256)) >> 8) - o) * v) >> 8)); };
      PFCanvas::setPixel(x, y, mix(0), mix(1), mix(2));
    }
  };
  for (int32_t p = 0; p < n - 1; p++) wire(X_[0][p], Y_[0][p], X_[0][p + 1], Y_[0][p + 1], glow[p], glow[p + 1], put);
  PFCanvas::present();
}
}  // namespace SweptArea
