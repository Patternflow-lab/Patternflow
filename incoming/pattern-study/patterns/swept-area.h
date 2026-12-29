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
const char* const KNOB_LABELS[4] = {"Bend", "Rods", "Stay", "Flash"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, RODS = 9, ENDS = 5 * RODS + 1, KEPT = 10, TICK = 16667;
constexpr int32_t SLOT = 620000, SWING = 450, OVER_ = 900;
constexpr uint8_t SCORE[8] = {1, 0, 1, 1, 0, 1, 1, 0};
constexpr int32_t EASE[25] = {0, 58, 117, 178, 242, 307, 375, 445, 518, 594, 674, 757, 845, 938, 1037, 1142, 1256, 1380, 1516, 1668, 1842, 2048, 2307, 2676, 4096};
constexpr int32_t BEND[5] = {1820, 5461, 10194, 16384, 21845}, LONG_[5] = {256, 256, 256, 350, 470}, BRIEF[5] = {256, 256, 256, 220, 170}, BEYOND = 38400;
constexpr int32_t LENS[5][RODS] = {{216, 66, 26, 11, 6, 3, 1, 1, 0}, {120, 50, 54, 28, 34, 14, 14, 7, 9}, {45, 25, 41, 31, 50, 29, 40, 25, 43}, {45, 25, 41, 31, 50, 29, 40, 25, 43}, {45, 25, 41, 31, 50, 29, 40, 25, 43}};
constexpr int32_t ROUND[5] = {0, 0, 0, 160, 256}, CURL[5] = {256, 256, 256, 320, 430};
constexpr int32_t LIFE[5] = {800, 2600, 4600, 6400, 8600};
constexpr int32_t SHEET[5] = {256, 190, 60, 0, 0}, WIRES[5] = {0, 130, 230, 256, 256}, LIMP[5] = {0, 1500, 5000, 9500, 14000}, GIVE[8] = {0, 256, 170, 128, 102, 85, 73, 64};
constexpr int32_t FULL_ = 96, REST = 72, DWELL = 24576, NEAR_ = 90, FAINT = 1280, MOST = 15360;
constexpr int32_t INK[2][15] = {{0, 0, 0, 44, 4, 36, 190, 20, 110, 255, 140, 180, 255, 245, 245}, {0, 0, 0, 2, 26, 14, 10, 120, 60, 150, 235, 120, 250, 255, 235}};
constexpr uint8_t CORE[3] = {255, 250, 240};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256}, FAST[4] = {6, 12, 6, 4};

float bendK = 0.0f, rodsK = 2.0f, stayK = 0.0f, flashK = 0.06f;  // where the Lab opens them

static uint8_t lit[2][N_], ink[2][768];
static int32_t sine[256], rod[RODS], X_[2][ENDS], Y_[2][ENDS], glow[ENDS], from_[KEPT], to_[KEPT], share_[KEPT], age_[KEPT], lasts_[KEPT], k_[4];
static int32_t bend_ = 0, round_ = 0, limp_ = 0, joints_ = 0, rot_ = 0, last_ = 0, before_ = 0, slot_ = 0, us_ = 0, tick_ = 0;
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
    for (int32_t l = 0; l < 2; l++) for (int32_t z = 0; z < 3; z++) ink[l][v * 3 + z] = (uint8_t)((INK[l][j * 3 + z] * (256 - f) + INK[l][j * 3 + 3 + z] * f) >> 8);
    left -= (int32_t)(((int64_t)left * 1016) >> 16);
  }
  memset(from_, 0, sizeof from_), memset(to_, 0, sizeof to_), memset(share_, 0, sizeof share_), memset(lasts_, 0, sizeof lasts_), memset(k_, 0, sizeof k_);
  last_ = 0, before_ = 0, slot_ = 0, us_ = 0, tick_ = 0, first = true, ask = false;
  seed_ = esp_random();
  joints_ = dice() & 510, rot_ = dice();  // every joint is bent one way or the other
  for (int32_t i = 0; i < KEPT; i++) age_[i] = 99000000;
}

// How the rods lie for these knobs
static void shape(int32_t bend, int32_t rods, int32_t longer, int32_t limp) {
  limp_ = limp, bend_ = (bend * pick(CURL, rods, 8)) >> 8, round_ = pick(ROUND, rods, 8);
  const int32_t i = least(3, rods >> 8), f = rods - (i << 8);
  for (int32_t r = 0; r < RODS; r++) rod[r] = ((LENS[i][r] * (256 - f) + LENS[i + 1][r] * f) * longer) >> 8;
}
static void shaped() { shape(pick(BEND, k_[0] + 256, 7), k_[1], pick(LONG_, k_[0] + 256, 7), pick(LIMP, k_[3], 6)); }

// The line `e` of 4096 of the way from the one set of joints to the other, with its middle in the middle of the panel. It gives back how many points it has
static int32_t pose(int32_t from, int32_t to, int32_t rot, int32_t e, int32_t w) {
  int32_t* const X = X_[w];
  int32_t* const Y = Y_[w];
  const int32_t turn = from ^ to, one = turn & (turn - 1) ? 0 : turn, late = one && limp_ ? ((wave(e * 8) * limp_) >> 14) * (to & turn ? -1 : 1) : 0;  // while one joint turns, the rest give way to it, the near ones most
  int32_t which = 0;
  while (one >> (which + 1)) which++;
  int32_t n = 1, x = 0, y = 0, h = rot, mx = 0, my = 0, all = 0, t = 0;
  X[0] = 0, Y[0] = 0;
  const auto go = [&](int32_t l, int32_t a) {
    const int32_t x0 = x, y0 = y, q = l >> 6;
    x += (wave(a + 16384) * l) >> 14, y += (wave(a) * l) >> 14;
    mx += ((x0 + x) >> 3) * q, my += ((y0 + y) >> 3) * q, all += q, X[n] = x, Y[n++] = y;
  };
  for (int32_t r = 0; r < RODS; r++) {
    int32_t next = 0;
    if (r < RODS - 1) { const int32_t a = ((from >> (r + 1)) & 1) * 2 - 1, b = ((to >> (r + 1)) & 1) * 2 - 1; next = ((a * 4096 + (b - a) * e) * bend_) >> 12; if (late && which != r + 1) next += (late * GIVE[size(r + 1 - which)]) >> 8; }
    h += t;
    if (!round_) go(rod[r], h);
    else { const int32_t f = (rod[r] * round_) >> 10; go(f, h - ((3 * t) >> 3)), go(f, h - (t >> 3)), go(rod[r] - 4 * f, h), go(f, h + (next >> 3)), go(f, h + ((3 * next) >> 3)); }
    t = next;
  }
  mx = W_ * 128 - (mx / all) * 4, my = H_ * 128 - (my / all) * 4;
  for (int32_t i = 0; i < n; i++) X[i] += mx, Y[i] += my;
  X[0] -= (wave(rot + 16384) * BEYOND) >> 14, Y[0] -= (wave(rot) * BEYOND) >> 14, X[n - 1] += (wave(h + 16384) * BEYOND) >> 14, Y[n - 1] += (wave(h) * BEYOND) >> 14;  // the two ends run on out of the panel
  return n;
}
static int32_t count(int32_t v) { int32_t n = 0; for (; v; v >>= 1) n += v & 1; return n; }
static int32_t spun(int32_t from, int32_t to) { return 2 * (count(to & ~from) - count(from & ~to)); }  // how far a swing turns the far end against the near one, in bends

// A swing begins: the joints go to `to`, and the two sides of the line share the turn so that its ends come to stand over one another
static void swing(int32_t to, int32_t age, int32_t lasts) {
  const int32_t bend = bend_, D = spun(joints_, to);
  shape(BEND[2], 512, 256, 0);  // whatever the knobs say, the choice is made for the line as it opens
  int32_t best = 128, cost = 1 << 30;
  for (int32_t z = 40; z <= 216; z += 16) {
    const int32_t n = pose(to, to, rot_ - ((D * bend_ * z) >> 8), 0, 0), dx = size(X_[0][n - 1] - X_[0][0]), dy = size(Y_[0][n - 1] - Y_[0][0]), c = size(2 * dx - dy) * 256 / (dx + dy + 1) + (size(z - 128) >> 1);
    if (c < cost) cost = c, best = z;
  }
  shaped();
  for (int32_t i = KEPT - 1; i; i--) from_[i] = from_[i - 1], to_[i] = to_[i - 1], share_[i] = share_[i - 1], age_[i] = age_[i - 1], lasts_[i] = lasts_[i - 1];
  from_[0] = joints_, to_[0] = to, share_[0] = best, age_[0] = age, lasts_[0] = lasts;
  joints_ = to, rot_ = (rot_ - ((D * bend * best) >> 8)) & 65535;
}
static void beat(int32_t age) {
  shape(BEND[2], 512, 256, 0), pose(joints_, joints_, rot_, 0, 0);
  int32_t j = 0, near = 1 << 30;
  for (int32_t i = 0; i < 3; i++) {  // of three joints, the one nearest the middle, and never one of the last two
    int32_t t = 1 + ((dice() * (RODS - 1)) >> 16);
    while (t == last_ || t == before_) t = 1 + (t % (RODS - 1));
    const int32_t off = size(X_[0][t] - W_ * 128) + size(Y_[0][t] - H_ * 128);
    if (off < near) near = off, j = t;
  }
  shaped();
  before_ = last_, last_ = j;
  swing(joints_ ^ (1 << j), age, SWING);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &rodsK, &stayK, &flashK};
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
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); }
  }
  shaped();
  for (int32_t i = 0; i < KEPT; i++) age_[i] = least(99000000, age_[i] + us);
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
  const int32_t dx = (qx[1] - qx[0]) >> 4, dy = (qy[1] - qy[0]) >> 4, far = (dx * dx + dy * dy) >> 4, gx = far > 63 ? (i1 - i0) * dx / far : 0, gy = far > 63 ? (i1 - i0) * dy / far : 0, lo = least(i0, i1), hi = most(i0, i1);
  Edge es[4];
  for (int32_t e = 0; e < 4; e++) edge(es[e], qx[e], qy[e], qx[(e + 1) & 3], qy[(e + 1) & 3]);
  const auto run = [&](int32_t y, int32_t from, int32_t to) {
    const int32_t a = most(0, (from + 127) >> 8), b = least(W_ - 1, (to - 129) >> 8);
    if (a > b) return;
    int32_t v = i0 + ((gx * (a * 256 + 128 - qx[0])) >> 8) + ((gy * (y * 256 + 128 - qy[0])) >> 8);
    uint8_t* p = out + y * W_ + a;
    for (uint8_t* const stop = out + y * W_ + b; p <= stop; p++, v += gx) *p = (uint8_t)least(255, *p + (clip(v, lo, hi) >> 8));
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
// One rod as a wire, a light in every column of it or in every row
template <typename F> static void wire(int32_t x0, int32_t y0, int32_t x1, int32_t y1, F put) {
  const int32_t dx = x1 - x0, dy = y1 - y0;
  if (size(dx) >= size(dy)) {
    if (!dx) return;
    const int32_t m = dy * 4096 / dx, a = most(0, (least(x0, x1) + 127) >> 8), b = least(W_ - 1, (most(x0, x1) - 129) >> 8);
    for (int32_t x = a; x <= b; x++) put(x, (y0 + ((m * (x * 256 + 128 - x0)) >> 12)) >> 8, false);
  } else {
    const int32_t m = dx * 4096 / dy, a = most(0, (least(y0, y1) + 127) >> 8), b = least(H_ - 1, (most(y0, y1) - 129) >> 8);
    for (int32_t y = a; y <= b; y++) put((x0 + ((m * (y * 256 + 128 - y0)) >> 12)) >> 8, y, true);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t life = (pick(LIFE, k_[2] + 256, 7) * pick(BRIEF, k_[0] + 256, 7)) >> 8, bend = bend_, parts = round_ ? 5 : 1;
  const int32_t thin = pick(SHEET, k_[3], 6), thread = pick(WIRES, k_[3], 6);
  memset(lit, 0, sizeof lit);
  for (int32_t i = 0, rot = rot_; i < KEPT; i++) {  // from the last swing back, each from how the line lay before it
    const int32_t D = spun(from_[i], to_[i]), age = age_[i] / 1000, back = (D * bend * share_[i]) >> 8, start = rot + back;
    rot = start;
    if (age >= life) break;
    const int32_t fade = (life - age) * 256 / life, w = (fade * fade) >> 8, u = age >= lasts_[i] ? 4096 : age * 4096 / lasts_[i], over = lasts_[i] == OVER_ ? 1 : 2;
    const int32_t m = 4096 - u, done = 4096 - ((((m * m) >> 12) * m) >> 12), n = pose(from_[i], to_[i], start, 0, 0);
    uint8_t* side[RODS];
    for (int32_t r = 0, v = 0; r < RODS; r++) { if (r) v += ((to_[i] >> r) & 1) - ((from_[i] >> r) & 1); side[r] = lit[512 * v > D * share_[i] ? 1 : 0]; }
    const auto wires = [&](int32_t v, int32_t q) {
      if (v) for (int32_t p = 0; p < n - 1; p++) {
        uint8_t* const out = side[p / parts];
        wire(X_[q][p], Y_[q][p], X_[q][p + 1], Y_[q][p + 1], [&](int32_t c, int32_t r, bool) { if (c >= 0 && r >= 0 && c < W_ && r < H_) { uint8_t& o = out[r * W_ + c]; o = (uint8_t)least(255, o + v); } });
      }
    };
    int32_t a = 0;
    wires((REST * w) >> 8, 0);
    for (int32_t q = over; q <= 24; q += over) {
      const int32_t from = (q - over) * 4096 / 24, whole = q * 4096 / 24, e = least(done, whole), b = 1 - a;
      if (e <= from) break;
      pose(from_[i], to_[i], start - ((back * e) >> 12), e, b);
      if (thin) {
        const int32_t took = (EASE[q] - EASE[q - over]) * (e - from) / (whole - from), much = (w * thin) >> 8;
        for (int32_t p = 0; p < n; p++) {
          const int32_t dx = size(X_[b][p] - X_[a][p]), dy = size(Y_[b][p] - Y_[a][p]);
          glow[p] = (clip(DWELL * took / (most(dx, dy) + ((least(dx, dy) * 3) >> 3) + NEAR_), FAINT, MOST) * much) >> 8;
        }
        for (int32_t p = 0; p < n - 1; p++) {
          const int32_t qx[4] = {X_[a][p], X_[a][p + 1], X_[b][p + 1], X_[b][p]}, qy[4] = {Y_[a][p], Y_[a][p + 1], Y_[b][p + 1], Y_[b][p]};
          sheet(side[p / parts], qx, qy, glow[p], glow[p + 1]);
        }
      }
      if (e == whole && q < 24 && !(q & 1)) wires((((thread * w) >> 8) * FULL_) >> 8, b);
      a = b;
    }
  }
  for (int32_t r = 0, p = 0; r < H_; r++) for (int32_t c = 0; c < W_; c++, p++) {
    const uint8_t* const a = ink[0] + lit[0][p] * 3;
    const uint8_t* const b = ink[1] + lit[1][p] * 3;
    PFCanvas::setPixel(c, r, (uint8_t)least(255, a[0] + b[0]), (uint8_t)least(255, a[1] + b[1]), (uint8_t)least(255, a[2] + b[2]));
  }
  const int32_t m = 4096 - least(4096, least(lasts_[0], age_[0] / 1000) * 4096 / lasts_[0]), e = 4096 - ((((m * m) >> 12) * m) >> 12), back = (spun(from_[0], to_[0]) * bend * share_[0]) >> 8, n = pose(from_[0], to_[0], rot_ + back - ((back * e) >> 12), e, 0);
  const auto put = [](int32_t c, int32_t r, bool down) {
    for (int32_t t = 0; t < 2; t++) { const int32_t x = down ? c - t : c, y = down ? r : r - t; if (x >= 0 && y >= 0 && x < W_ && y < H_) PFCanvas::setPixel(x, y, CORE[0], CORE[1], CORE[2]); }
  };
  for (int32_t p = 0; p < n - 1; p++) wire(X_[0][p], Y_[0][p], X_[0][p + 1], Y_[0][p + 1], put);
  PFCanvas::present();
}
}  // namespace SweptArea
