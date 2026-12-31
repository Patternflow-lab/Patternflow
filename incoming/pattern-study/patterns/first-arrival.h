// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: First Arrival
// Author:  patternflow-lab
// Lineage: original, pattern round 810, sheet 812. Straight lines that run out
//          from their middles, and the first at a place stops the others. From
//          memory
// Twin:    incoming/pattern-study/patterns/first-arrival.js (the JavaScript is the source of truth)
//
// The device's copy of First Arrival, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. All in whole numbers. The lines run out once a frame over a panel of
// bytes that says who is where first, an LED at a time. That and drawing them
// is what K1 makes longer. Then the light goes over the panel twice, down and
// back up, and a wall takes all of it. What a row gets from the row before it is
// worked out eight LEDs at a time where the compiler can, and so is how far an
// LED may go in one frame. These two are more than half of the work and they are
// the same whatever the knobs do. What is read over and over is static, 30 KB.
// The rows of the lines, whose each LED is and what was shown last lie in 57 KB from PFMem in setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace FirstArrival {
const char* NAME = "First Arrival";
const char* const KNOB_LABELS[4] = {"Lines", "Reach", "Square", "Comb"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 28, FEW = 768, SOME = 2304, ALL = 1408;  // the lines there are, and how many are out with K1 down, halfway and up, 256 to one
constexpr int32_t LONG = 170 * 256;  // as far as an arm goes if nothing stops it, 256 to an LED
constexpr int32_t WALK = 120 * 256, PACE = 190 * 256, GAIN = 520, BACK = 220, SLIP = 200;  // how fast an arm runs out at first and at most, how soon it gets there, how fast one that is not wanted draws in and how fast what was cut off runs away, LEDs a second
constexpr int32_t LEAD = 5 * 256;  // a line that is already through a place keeps it until another is this much nearer
constexpr int32_t SOFT = 205;  // an arm gets thinner and darker towards an end that is in the open, over twenty LEDs
constexpr int32_t BASE = 1500, SHARE = 1700;  // the light of a line, 4096 to all: a little that all have, and a share that is spread over its length
constexpr int32_t STILL = 900, SPENT = 700;  // a line lights what it has just swept. How fast it must go for half of that, 256 to an LED a second, and what is left of one that stands still, 4096 to all
constexpr int32_t SENSE = 120, BURN = 150;  // how soon the light follows how fast it goes and how long it is
constexpr int32_t CLOSE = 4700, OPEN = 3492;  // how far apart the middles of the lines are with K1 down, and how much farther halfway, 8192 to where they were dealt
constexpr int32_t TILT = 3100, ROCK = 8000;  // how far the whole panel leans to and fro, and how far the lines turn together with K4 up, 65536 to a turn
constexpr int32_t SWAYX = 10, SWAYY = 12, SLIDE = 12;  // how far the middle of a line wanders, and how far it slides with K3 up, LEDs
constexpr int32_t REACH[9] = {410, 1400, 2560, 4200, 6600, 12600, 19000, 24500, 30000};  // how far light gets before all of it is gone, at nine places of K2, 256 to an LED
constexpr int32_t SHOVE = 2200, CALM = 170, REST = 1200;  // how much faster everything goes after a tap, 256 to as fast again, how soon that is over, and how soon the next can be as strong
constexpr int32_t OPEN_UP = 240;  // how soon an end that was shut gets thin
constexpr int32_t LOOSE = 12, FADE = 8192;  // how many cut pieces there may be at once. One gets darker once it is shorter than this
constexpr int32_t ROWS = 2600;  // rows of lines there can be on the panel at once
constexpr int32_t FILL = 130, SOAK = 4;  // how fast an LED may get brighter or darker, so that a dark place that is opened takes a tenth of a second or two to fill, and longer the farther light gets. What it gets in a frame is also no more than a share of what it lacks, or faint light comes up as a disc with a hard edge. Only a line that comes by makes it dark at once
constexpr int32_t INK[6][3] = {{0, 0, 0}, {0, 30, 44}, {0, 96, 120}, {60, 180, 190}, {255, 210, 150}, {255, 252, 240}};

float linesK = 0.0f, reachK = 2.0f, squareK = 0.0f, combK = 0.06f;  // where the Lab opens them

struct Row {  // an LED where a line lies, and what those beside it get
  int16_t at, step, far, near, on;
  uint16_t part;
  uint8_t ok, who;  // what of it is on the panel, and whose it is
  int16_t edge;  // where the line itself lies in this row, 64 to an LED
};
static uint8_t* seen_ = nullptr;  // what was shown last
static uint8_t* own_ = nullptr;  // whose wall it is
static Row* rows_ = nullptr;
static uint8_t wall_[W * H];
static int16_t light_[W * H];
static int16_t glow_[160];
static uint32_t ink_[256];
static uint32_t seed_;
static int32_t k_[4], on_, part_, clock_, push_, hit_, power_, long_, many_, less_, since_, count_;
static int32_t cx_[N], cy_[N], fast_[N], from_[N], rx_[N], ry_[N], px_[N], py_[N];  // where each is and how it wanders and swings
static int32_t lit_[N], here_[N], steep_[N], row_[N], at_[N], by_[N], inc_[N], off_[N], way_[N];
static int32_t th_[N], x_[N], y_[N], c_[N], s_[N], w_[N], u_[N], ww_[N], uu_[N];  // how it lay a step ago, how fast it turns and how fast its middle goes
static int32_t len_[2 * N], run_[2 * N], seal_[2 * N], shine_[2 * N], stop_[2 * N], was_[2 * N], top_[2 * N], d_[2 * N], n_[2 * N], live_[2 * N], free_[2 * N];
static int32_t who_[LOOSE], a_[LOOSE], e_[LOOSE], v_[LOOSE], shut_[LOOSE];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint64_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t turn(int32_t rate) { return (int32_t)(((uint32_t)clock_ * (uint32_t)rate) >> 16); }  // where something is that goes round so fast
static uint32_t tone(int32_t i) {
  const int32_t f = i * 5, j = f >> 8;
  uint32_t all = 0;
  for (int32_t z = 0; z < 3; z++) all |= (uint32_t)(INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * (f & 255)) >> 8)) << (8 * z);
  return all;
}

static inline int32_t soon(int32_t v) { return v + ((v * (4096 - v) * 5) >> 15); }  // a knob that has done two thirds of what it does when it is halfway
static void place(int32_t t) {  // where every line lies now, and how fast it goes
  const int32_t q = soon(k_[2] >> 4), comb = soon(most(0, k_[3] - 3932) * 64 / 963), free = 4096 - ((comb * 3900) >> 12);
  const int32_t out = CLOSE + ((((k_[0] + 65536) >> 5) * OPEN) >> 11) - q;  // how far apart their middles are
  const int32_t dir = 16384 + ((sine(turn(40000)) * ((TILT * (4096 - q)) >> 12)) >> 14) + ((sine(turn(210000)) * ((ROCK * (4096 - free)) >> 12)) >> 14), slide = q * SLIDE;
  for (int32_t i = 0; i < N; i++) {
    const int32_t x = clip(W * 8192 + (cx_[i] * 2 - W) * out + sine(turn(rx_[i]) + px_[i]) * SWAYX + ((sine(turn(rx_[i] * 2) + py_[i]) * (slide >> 4)) >> 8), 16384, (W - 2) * 16384), y = clip(H * 8192 + (cy_[i] * 2 - H) * out + sine(turn(ry_[i]) + py_[i]) * SWAYY + ((sine(turn(ry_[i] * 2) + px_[i]) * (slide >> 3)) >> 8), 16384, (H - 2) * 16384);
    const int32_t swing = (sine(turn(fast_[i]) + from_[i]) * (4096 - q)) >> 12, th = dir + ((((i & 1) * 16384 + swing) * free) >> 12);
    const int32_t c = sine(th + 16384), n = sine(th), steep = mag(n) >= mag(c) ? 1 : 0, major = steep ? n : c, minor = steep ? c : n, z = steep ? y : x;
    steep_[i] = steep, way_[i] = major > 0 ? 1 : -1, by_[i] = minor * 16384 / major, inc_[i] = 4194304 / mag(major);
    row_[i] = (z + 8192) >> 14, off_[i] = ((row_[i] * 16384 - z) >> 6) * way_[i];
    at_[i] = (steep ? x : y) + ((((row_[i] * 16384 - z) >> 2) * (by_[i] >> 2)) >> 10);
    if (t) {
      const int32_t e = (((th - th_[i] + 32768) & 65535) - 32768) * 1024, X = clip(x - x_[i], -131072, 131072) >> 2, Y = clip(y - y_[i], -131072, 131072) >> 2;
      ww_[i] += (clip(e / t, -60000, 60000) - ww_[i]) * t / (t + SENSE), uu_[i] += (((c * Y - n * X) >> 12) * 16 / t - uu_[i]) * t / (t + SENSE);
      w_[i] += (ww_[i] - w_[i]) * t / (t + SENSE), u_[i] += (uu_[i] - u_[i]) * t / (t + SENSE);  // twice over, or a click would light a whole line in one frame
    }
    th_[i] = th, x_[i] = x, y_[i] = y, c_[i] = c, s_[i] = n;
  }
}

static void race(int32_t t) {  // every arm runs out from the middle of its line, all of them together, and the first at a place keeps it
  memset(wall_, 0, sizeof(wall_));
  int32_t left = 0;
  for (int32_t a = 0; a < 2 * N; a++) {
    const int32_t i = a >> 1;
    const bool want = i * 256 < many_;
    was_[a] = len_[a], stop_[a] = 0, n_[a] = 0;
    if (!want && !here_[i]) { len_[a] = run_[a] = 0; continue; }
    run_[a] = least(PACE, most(WALK, run_[a] + ((GAIN * t) >> 2))), top_[a] = least(most(want ? least(LONG, (many_ - i * 256) * 90) : 0, len_[a] - ((BACK * t) >> 2)), len_[a] + (((run_[a] >> 4) * t) >> 6));
    d_[a] = ((a & 1 ? -off_[i] : off_[i]) * inc_[i]) >> 8, live_[left++] = a;
    if (a & 1) continue;
    const int32_t near = steep_[i] ? W : 1, side = steep_[i] ? 1 : W, wide = steep_[i] ? W : H, x = at_[i] >> 14;
    for (int32_t z = x; z < x + 2; z++) if (z >= 0 && z < wide && !wall_[row_[i] * near + z * side]) wall_[row_[i] * near + z * side] = (uint8_t)(i + 1);
  }
  for (int32_t tau = 0; left; tau += 256) for (int32_t j = 0, all = left, a = left = 0; j < all; j++) {
    live_[left++] = a = live_[j];  // the ones that still run
    const int32_t i = a >> 1, held = was_[a] - 512, to = tau < held ? least(tau + LEAD, held) : tau;
    if (d_[a] >= to && tau < LONG + 512) continue;
    const int32_t steep = steep_[i], near = steep ? W : 1, side = steep ? 1 : W, wide = steep ? W : H, high = steep ? H : W, way = a & 1 ? -way_[i] : way_[i], inc = inc_[i];
    while (d_[a] < to || tau >= LONG + 512) {
      const int32_t m = n_[a] + 1, y = row_[i] + way * m, x = (at_[i] + way * by_[i] * m) >> 14;
      if (y < 0 || y >= high || x < -1 || x >= wide || d_[a] + inc > top_[a]) { left--; break; }
      const int32_t o = y * near + x * side, p = x >= 0 ? wall_[o] : 0, q = x < wide - 1 ? wall_[o + side] : 0;
      if ((p && p != i + 1) || (q && q != i + 1)) { stop_[a] = 1, left--; break; }
      if (x >= 0) wall_[o] = (uint8_t)(i + 1);
      if (x < wide - 1) wall_[o + side] = (uint8_t)(i + 1);
      n_[a] = m, d_[a] += inc;
    }
  }
}

static void step(int32_t t) {
  power_ += (4096 - power_) * t / (t + REST), hit_ -= hit_ * t / (t + CALM), push_ += (hit_ - push_) * t / (t + 40), clock_ = (int32_t)(((uint32_t)clock_ + (uint32_t)(t + ((push_ * t) >> 8))) & 0x7fffffffu);
  const int32_t k = k_[0] + 65536;
  many_ = FEW + (k < 65536 ? ((k >> 4) * SOME) >> 12 : SOME + ((((k - 65536) >> 4) * ALL) >> 12));
  place(t), race(t);
  for (int32_t a = 0; a < 2 * N; a++) {
    const int32_t i = a >> 1;
    if (!here_[i] && i * 256 >= many_) continue;
    const int32_t to = stop_[a] ? most(0, d_[a]) : top_[a];
    if (stop_[a]) {
      run_[a] = 0;
      if (was_[a] > to + 768) {  // the rest of it is cut off and runs on by itself
        int32_t z = 0;
        for (int32_t j = 1; j < LOOSE; j++) if (e_[j] - a_[j] < e_[z] - a_[z]) z = j;
        who_[z] = a, a_[z] = to, e_[z] = was_[a], v_[z] = 60 * 256, shut_[z] = 4096;
      }
    }
    len_[a] = to, free_[a] = stop_[a] ? 0 : least(4096, free_[a] + t);
    const int32_t full = free_[a] < 90 ? 4096 : 0;
    seal_[a] += (full - seal_[a]) * t / (t + (full ? 60 : OPEN_UP)), shine_[a] += (full - shine_[a]) * t / (t + OPEN_UP);  // it stops the light at once and gives its own bit by bit
  }
  for (int32_t j = 0; j < LOOSE; j++) if (a_[j] < e_[j]) {
    v_[j] = least(SLIP * 256, v_[j] + ((500 * t) >> 2)), a_[j] += ((v_[j] >> 4) * t) >> 6, shut_[j] -= shut_[j] * t / (t + OPEN_UP);
    if (a_[j] >= e_[j]) a_[j] = e_[j] = 0;
  }
  int32_t all = 0, sum = 0;
  for (int32_t i = 0; i < N; i++) all += here_[i], sum += ((len_[2 * i] + len_[2 * i + 1] + 2560) >> 8) * here_[i];
  long_ += (sum / most(1, all >> 8) - long_) * t / (t + 200);  // as long as they are on average
  for (int32_t i = 0; i < N; i++) {
    const int32_t is = len_[2 * i] + len_[2 * i + 1], d = (i * 256 < many_ || is > 512 ? 4096 : 0) - here_[i];
    here_[i] += mag(d) < 64 ? d : d * t / (t + 60);
    const int32_t to = least(4095, BASE + SHARE * long_ / (is + 2560));
    lit_[i] = here_[i] < 64 ? BASE : lit_[i] + (to - lit_[i]) * t / (t + BURN);
  }
}

void setup() {
  if (!seen_) seen_ = (uint8_t*)PFMem::alloc(W * H);
  if (!own_) own_ = (uint8_t*)PFMem::alloc(W * H);
  if (!rows_) rows_ = (Row*)PFMem::alloc(ROWS * sizeof(Row));
  if (!seen_ || !rows_) return;
  memset(seen_, 0, W * H);
  seed_ = esp_random();
  on_ = part_ = push_ = hit_ = 0, power_ = 4096, long_ = 20000, since_ = 1 << 20;
  k_[0] = k_[2] = k_[3] = 0, k_[1] = 131072;
  memset(here_, 0, sizeof(here_)), memset(len_, 0, sizeof(len_)), memset(run_, 0, sizeof(run_)), memset(seal_, 0, sizeof(seal_)), memset(free_, 0, sizeof(free_)), memset(stop_, 0, sizeof(stop_)), memset(d_, 0, sizeof(d_)), memset(top_, 0, sizeof(top_)), memset(w_, 0, sizeof(w_)), memset(u_, 0, sizeof(u_)), memset(ww_, 0, sizeof(ww_)), memset(uu_, 0, sizeof(uu_)), memset(a_, 0, sizeof(a_)), memset(e_, 0, sizeof(e_));
  for (int32_t i = 0; i < 256; i++) ink_[i] = tone(i);
  for (int32_t i = 0; i < 160; i++) glow_[i] = (int16_t)least(4096, SPENT + 4600 * i * 16 / (i * 16 + STILL));
  for (int32_t i = 0; i < N; i++) {
    int32_t far = -1;
    for (int32_t k = 0; k < 14; k++) {  // as far from the others as one of a few throws
      const int32_t x = 13 + deal(38), y = i < 8 ? 36 + deal(56) : 14 + deal(100);
      int32_t near = 1 << 20;
      for (int32_t j = 0; j < i; j++) near = least(near, (x - cx_[j]) * (x - cx_[j]) + (y - cy_[j]) * (y - cy_[j]));
      if (near > far) far = near, cx_[i] = x, cy_[i] = y;
    }
    fast_[i] = 107000 + deal(100000), from_[i] = deal(65536), rx_[i] = 94000 + deal(80000), px_[i] = deal(65536), ry_[i] = 75000 + deal(64000), py_[i] = deal(65536), lit_[i] = 2000;
  }
  clock_ = deal(32768) * 65536;
  place(0);
  for (int32_t i = 0; i < 100; i++) step(17);  // they have run into each other before anyone looks
}

void update(float dt, const InputFrame& input) {
  if (!seen_ || !rows_) return;
  float* const knob[4] = {&linesK, &reachK, &squareK, &combK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  on_ = 1;
  if (input.btnPressed[3]) hit_ = most(hit_, ((SHOVE - many_ / 5 - (k_[1] >> 10) - (k_[2] >> 9) - (most(0, k_[3] - 3932) >> 7)) * power_) >> 12), power_ = (power_ * 3) >> 3;  // all at once the first time, and less while it has not come to rest
  since_ = least(1 << 20, since_ + t);
  if (t) step(t);
}

static void trace(int32_t a, int32_t from, int32_t to, int32_t shut, int32_t on, int32_t l0) {  // the rows of an arm that lie from here to there, or of a piece of it: how much light they stop, and how much the LEDs beside them get
  const int32_t i = a >> 1, steep = steep_[i], near = steep ? W : 1, side = steep ? 1 : W, wide = steep ? W : H, high = steep ? H : W, way = a & 1 ? -way_[i] : way_[i], by = way * by_[i];
  const int32_t inc = inc_[i], spin = ((a & 1 ? -w_[i] : w_[i]) * 1608) >> 8, cut = (least(256, 92672 / (256 + (mag(by_[i]) >> 6))) * less_) >> 8, tip = len_[a], plus = steep ? way_[i] : -way_[i], u0 = u_[i];
  const bool loose = from > 0;
  int32_t m = a & 1, d = (((a & 1 ? -off_[i] : off_[i]) * inc) >> 8) + m * inc;
  if (loose && from > d) { const int32_t skip = (from - d + inc - 1) / inc; m += skip, d += skip * inc; }
  int32_t y = row_[i] + way * m, at = at_[i] + by * m;
  Row* r = rows_ + count_;
  for (const int32_t end = to + (!loose && stop_[a] ? inc : 0); (d <= end || (!m && !loose)) && r < rows_ + ROWS; m++, d += inc, y += way, at += by) {
    const int32_t x = at >> 14, f = (at >> 6) & 255;
    if (y < 0 || y >= high || x < -2 || x > wide) break;
    const int32_t go = u0 + ((spin * (d >> 4)) >> 12), up = go > 0 ? plus : -plus, u = up > 0 ? f : 256 - f;  // its bright side is the one it leaves, and how far in the edge is
    const int32_t A = up > 0 ? x : x + 1, B = A + up, C = B + up, D = A - up, o = y * near + A * side, q = up * side;  // the LED the edge is in on its dark side, the one on its bright side, and what lies beside them
    const bool past = d > to && m > 0;  // the LED where it runs into the other. What lies beside it may be beyond that one
    const int32_t soft = (most(0, loose ? d - from : tip - d) * SOFT) >> 8, is = least(4096, on + soft), c = least(255, (shut + soft) >> 4), l = past ? 0 : (((l0 * glow_[least(159, mag(go) >> 4)]) >> 12) * is) >> 12;
    int32_t ok = 0;
    if (A >= 0 && A < wide) { ok = 1; if (wall_[o] < c) wall_[o] = (uint8_t)c, own_[o] = (uint8_t)i; }
    if (B >= 0 && B < wide) { ok |= 2; if (wall_[o + q] < c) wall_[o + q] = (uint8_t)c, own_[o + q] = (uint8_t)i; }
    if (!past) ok |= (C >= 0 && C < wide ? 4 : 0) | (D >= 0 && D < wide ? 8 : 0);
    const int32_t part = least(256, ((256 - u) * 3) >> 1);
    r->at = (int16_t)o, r->step = (int16_t)q, r->ok = (uint8_t)ok, r->part = (uint16_t)(256 - part), r->on = (int16_t)((l * part) >> 8), r->who = (uint8_t)i, r->edge = (int16_t)(at >> 8);
    r->far = (int16_t)most(0, l - (((512 - u) * cut) >> 8)), r->near = (int16_t)most(0, most((l * least(256, (u * 3) >> 1)) >> 8, l - (((256 - u) * cut) >> 8)));
    r++;
  }
  count_ = r - rows_;
}

static void flood() {  // the light goes on from LED to LED and gets less, down the panel and back up
  const int32_t less = less_, slant = (less * 181) >> 7;
  int16_t cost[W], row[W + 2];
  for (int32_t pass = 0; pass < 2; pass++) for (int32_t k = 0; k < H; k++) {
    const int32_t y = pass ? H - 1 - k : k;
    int16_t* const o = light_ + y * W;
    const uint8_t* const wall = wall_ + y * W;
    for (int32_t x = 0; x < W; x++) cost[x] = (int16_t)(wall[x] * 17 + less);
    if (k) {  // what it gets from the row before it
      const int16_t* const p = pass ? o + W : o - W;
      row[0] = row[W + 1] = 0;
      memcpy(row + 1, p, W * sizeof(int16_t));
      for (int32_t x = 0; x < W; x++) o[x] = (int16_t)most(o[x], most(row[x + 1], most(row[x], row[x + 2]) + less - slant) - cost[x]);
    }
    int32_t gone = 0, best;  // and along it. gone is all that was lost since the start of the row, and best the most there would be without it
    if (!pass) {
      best = o[0];
      for (int32_t x = 1; x < W; x++) gone += cost[x], best = most(best, o[x] + gone), o[x] = (int16_t)(best - gone);
    } else {
      best = o[W - 1];
      for (int32_t x = W - 2; x >= 0; x--) gone += cost[x], best = most(best, o[x] + gone), o[x] = (int16_t)(best - gone);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (seen_ && own_ && rows_) {
    const int32_t r = k_[1], j = least(7, r >> 15);
    less_ = 1048576 / (REACH[j] + (((REACH[j + 1] - REACH[j]) * ((r - j * 32768) >> 3)) >> 12)), count_ = 0;
    memset(wall_, 0, sizeof(wall_)), memset(light_, 0, sizeof(light_));
    for (int32_t a = 0; a < 2 * N; a++) if (here_[a >> 1]) trace(a, 0, len_[a], seal_[a], shine_[a], (lit_[a >> 1] * here_[a >> 1]) >> 12);
    for (int32_t z = 0; z < LOOSE; z++) if (a_[z] < e_[z]) trace(who_[z], most(1, a_[z]), e_[z], shut_[z], shut_[z], (((lit_[who_[z] >> 1] * here_[who_[z] >> 1]) >> 12) * least(FADE, e_[z] - a_[z])) >> 13);
    Row* const end = rows_ + count_;
    for (Row* r = rows_; r < end; r++) if (r->ok & 4) {  // where its light sets out
      const int32_t up = r->step, o = r->at + 2 * up, i = r->who, x = o & 63, y = o >> 6, X = steep_[i] ? r->edge : x * 64, Y = steep_[i] ? y * 64 : r->edge;
      int32_t open = 256;
      for (int32_t z = least(3, steep_[i] ? (up > 0 ? W - 1 - x : x) : up > 0 ? H - 1 - y : y), stop = r->ok & 2 ? -1 : 0, p = o + z * up; z >= stop; z--, p -= up) {  // the nearer another line lies on that side, the less there is, if the two are almost alike
        const int32_t n = own_[p];
        if (wall_[p] < 60 || n == i) continue;
        const int32_t lean = mag(s_[i] * c_[n] - c_[i] * s_[n]) >> 14, off = mag(c_[n] * (Y - (y_[n] >> 8)) - s_[n] * (X - (x_[n] >> 8))) >> 14;
        open = least(open, clip(most(((off * inc_[i]) >> 8) - 64, (lean - 5700) >> 4), 0, 256));
      }
      r->far = (int16_t)((r->far * open) >> 8), r->near = (int16_t)((r->near * open) >> 8), r->on = (int16_t)((r->on * open) >> 8);
      if (!wall_[o] && light_[o] < r->far) light_[o] = r->far;
    }
    flood();
    for (const Row* r = rows_; r < end; r++) if (r->ok & 2) {  // the LED on its bright side
      const int32_t o = r->at + r->step, c = o + r->step;
      light_[o] = (int16_t)most(most(light_[o], r->near), r->ok & 4 && !wall_[c] ? light_[c] : 0);
    }
    for (const Row* r = rows_; r < end; r++) if (r->ok & 1) {  // and the one on its dark side
      const int32_t o = r->at, next = r->ok & 8 ? light_[o - r->step] : 0;
      light_[o] = (int16_t)most(light_[o], most(r->on + ((next * r->part) >> 8), (next * 3) >> 2));
    }
    const int32_t by = least(255, (since_ * (FILL + least(110, less_))) >> 8), soft = least(256, since_ * SOAK);
    since_ = 0;
    for (int32_t y = 0; y < H; y++) {
      const int16_t* const o = light_ + y * W;
      int16_t row[W];
      if (y < 1 || y > H - 2) memcpy(row, o, sizeof(row));
      else for (int32_t x = 0; x < W; x++) {  // one LED with three brighter ones round it gets as much as the darkest of the three
        const int32_t a = o[x - 1], b = o[x + 1], c = o[x - W], d = o[x + W];
        row[x] = (int16_t)most(o[x], least(most(least(a, b), least(c, d)), least(most(a, b), most(c, d))));
      }
      const uint8_t* const wall = wall_ + y * W;
      uint8_t* const seen = seen_ + y * W;
      for (int32_t x = 0; x < W; x++) {
        const int32_t to = row[x] >> 4, was = seen[x], low = wall[x] > 60 ? 0 : was - by;
        row[x] = (int16_t)clip(to, low, was + least(by, 1 + (((to - was) * soft) >> 8)));
      }
      for (int32_t x = 0; x < W; x++) {
        const uint32_t v = ink_[row[x]];
        seen[x] = (uint8_t)row[x];
        PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)(v >> 8), (uint8_t)(v >> 16));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace FirstArrival
