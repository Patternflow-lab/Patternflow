// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Superplastic
// Author:  patternflow-lab
// Lineage: original, pattern round 800, sheet 802. Superplastic flow after
//          Ashby and Verrall, 1973, where grains change neighbours and do not
//          stretch. From memory
// Twin:    incoming/pattern-study/patterns/superplastic.js (the JavaScript is the source of truth)
//
// The device's copy of Superplastic, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No piece moves in memory while the sheet is drawn. The strips along
// the pull and those across it are laid once a frame, and an LED finds its
// strip in each by stepping on from the one its neighbour was in. The pair
// they cross in is worked out the first time an LED of it comes up, with one
// or two square roots, and kept for the frame. An LED then asks how far it is
// from the cut and from the sides, and only one that lies on a side asks the
// next piece too. From one LED to the next in a pair both only go up by so
// much, so nothing is multiplied there. About once in three seconds all pairs have turned, and what the
// pieces are made of is written over into the new order.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Superplastic {
const char* NAME = "Superplastic";
const char* const KNOB_LABELS[4] = {"Hold", "Slab", "Slant", "Pare"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE[4] = {64, 64, 41, 41};  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, a little longer for K1 and K2, which haul the whole sheet, 1024 to a second
constexpr int32_t N = 40, DEEP = 24, MOST = 150;  // how many strips either side of the still spot, how many sharings back and ahead they are worked out from, and how many pairs there is room for in a frame
constexpr int32_t STILL[2] = {27, 50}, ASIDE[2][2] = {{-4, -20}, {20, 42}}, PULL[2] = {1670, 3740};  // the spot that stands still with the knobs at the opening, how far K2 up and K3 up take it from there, and the way out from it, 4096 to one
constexpr int32_t SIZE[2] = {40, 30}, GROW[2] = {3400, 7400};  // how long along the pull and across it the piece on the still spot is when its turn begins, LEDs, with the knobs at the opening. And what K2 down and K2 up make of that, 4096 to the same
constexpr int32_t HELD[2] = {1050000, 950000};  // how much sooner K1 down has a pair turn, and how much later K1 up, 1048576 to twice as long
constexpr int32_t EVEN[3] = {2048, 760, 1300};  // what the larger of a pair gets with K2 down, and what K2 adds half way up and all the way, 4096 to all of it
constexpr int32_t RATE[2] = {360, 80}, TUG = 320000, EASE[4] = {600, 1400, 1000, 2200};  // how fast the sheet is drawn, 1048576 to twice as long, in a 1024th of a second: always, and in the middle of a turning besides. How far a tap pulls it, 1048576 to twice as long, and half as far with K4 up. How much slower with K1 down, with K1 up, with K3 up and with K4 up, 4096 to standing still.
constexpr int32_t TURNS = 3200;  // how much of the time between two turnings a turning takes, 4096 to all of it
constexpr int32_t LEAN = 1360, WIDER = 5200, SPIN = 560, CALM = 1600;  // how far K3 leans, half a turn being 4096, how much it makes up for how thin that leaves them, how far it turns the way out as well, and how much of that and of the way it takes the still spot is left with K2 down, 4096 to all of it
constexpr int32_t SLOPE[2] = {3277, 2458};  // which way a piece gets brighter
constexpr int32_t FLARE = 255, REACH = 10;  // how much of what the pieces lack the cut makes up while it swings, 255 to all of it and a quarter of that with K4 up, and how many LEDs away half of it is left
constexpr int32_t DARK = 70, HOT = 212;  // which pieces are dark and which are of the other colour, 256 to all of them
constexpr uint32_t ROOTS[8] = {46341, 38968, 35734, 34219, 33485, 33124, 32946, 32857};  // the square root of two, the root of that, and so on, 32768 to one
constexpr int32_t INK[2][5][4] = {  // how a piece heats up, 255 to all it has
  {{0, 0, 0, 0}, {24, 8, 3, 30}, {84, 66, 38, 160}, {156, 166, 134, 250}, {255, 250, 242, 255}},
  {{0, 0, 0, 0}, {24, 34, 2, 10}, {84, 180, 26, 34}, {156, 255, 88, 66}, {255, 255, 212, 190}},
};

struct Pair {  // two pieces side by side in a strip along the pull. 64 to an LED
  int32_t u, v, w, h, ea, eb, ec;  // where it lies, how big it is, and how far a spot is from the cut
  int32_t lo[2], span[2], rise[2], cu[2], cv[2], cp[2], u0[2], u1[2], v0[2], v1[2];  // for each of the two: where it is darkest, how far on it is brightest, how fast it gets there, what is pared off its sides, its ends and the cut, and between where and where an LED lies wholly in it
  int16_t from[2], ink[2], flare[2];  // how bright it is at the least and in which colour, how bright the cut burns on it
};

float holdK = 0.0f, slabK = 2.0f, slantK = 0.0f, pareK = 0.06f;  // where the Lab opens them

static uint32_t tone_[512], seed_;
static int32_t k_[4], on_, part_, rest_, push_;
static int32_t level_, e_, ease_, tau_, hold_, more_, long_[2], f_, c0_, l_, xc_, yc_, sn_, cs_, ox_, oy_, x_, y_, grow_, thin_, n_;
static int8_t nu_[2 * N], nv_[2 * N];
static uint8_t way_[2 * N], had_[2 * N * (N + 2)];
static int32_t u_[2 * N + 1], v_[2 * N + 1], pow_[2 * DEEP + 1];
static uint16_t twice_[257], glow_[256];
static uint8_t* kind_ = nullptr;
static uint8_t* next_ = nullptr;
static Pair pair_[MOST];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static inline int32_t at(int32_t i, int32_t j) { return (i + N) * 2 * N + j + N; }
static int32_t coin(int32_t m, int32_t w) { return (int32_t)((mix(mix(seed_, (uint32_t)m), (uint32_t)w) >> 9) & 1u); }  // 1: which half across the still spot is in, 2: which half along
static int32_t first(int32_t m) { return coin(m, 1) ^ coin(m >> 1, 3) ^ (m & 1); }  // whether the first of a pair is the larger. Out of every two turnings the still spot is in the larger once, or all there is to see soon lies in a few strips
static int32_t turnway(int32_t i, int32_t m) { return i ? (int32_t)((mix(mix(seed_, (uint32_t)(4 * m + 3)), (uint32_t)(i + 4096)) >> 7) & 1u) : coin(m, 2) ^ coin(m, 1); }  // which way round the pairs of a strip turn
static uint8_t fresh(int32_t i, int32_t j) {  // what a piece that comes in is made of. A great slab is never dark
  const int32_t c = (int32_t)(mix(mix(seed_, (uint32_t)(level_ + 77777)), (uint32_t)at(i, j)) & 255u);
  return (uint8_t)(c < DARK && nu_[i + N] + nv_[j + N] > 0 ? c + DARK : c);
}

static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t sine(int32_t t) {  // of half a turn, 4096 to one
  const int32_t p = (t * (4096 - t)) >> 12;
  return 65536 * p / (20480 - 4 * p);
}
static int32_t soft(int32_t x) { return (((x * x) >> 12) * (12288 - 2 * x)) >> 12; }  // from 0 to 4096, slow at both ends
static int32_t octaves(int32_t v) {  // how often v doubles until it is 4096, 65536 to once
  uint32_t x = (uint32_t)v * 8;
  int32_t r = 0;
  while (x < 32768) x *= 2, r += 65536;
  for (int32_t b = 32768; b; b >>= 1) {
    x = (x * x) >> 15;
    if (x >= 65536) x >>= 1, r -= b;
  }
  return r;
}
static int32_t twofold(int32_t e) {  // 2 to the e, e 65536 to one and the answer 4096
  const int32_t o = e >> 16, f = (e >> 8) & 255, r = e & 255, t = twice_[f] + (((twice_[f + 1] - twice_[f]) * r) >> 8);
  return o >= 0 ? (t << o) >> 2 : t >> (2 - o);
}

static int32_t part(int32_t m) { return first(m) ? more_ : 4096 - more_; }  // what the first of a pair gets
static void share() {  // where in its strips the still spot lies, 65536 to all of one, and how much longer the sheet gets until the next turning
  const int32_t k = level_;
  f_ = part(k);
  l_ = long_[c0_ ^ first(k)];  // the still spot is in the larger half or in the smaller one
  int32_t x = 32768, y = 32768;
  for (int32_t n = DEEP - 1; n >= 0; n--) {
    const int32_t f = turnway(0, k + n) ? 4096 - part(k + n) : part(k + n), g = part(k - 1 - n);
    x = coin(k + n, 2) ? f * 16 + (((4096 - f) * x) >> 12) : (f * x) >> 12;
    y = coin(k - 1 - n, 1) ? g * 16 + (((4096 - g) * y) >> 12) : (g * y) >> 12;
  }
  xc_ = x, yc_ = y;
}

static void strips() {  // which strips are how often the larger half of a pair, counted from the one on the still spot
  const int32_t k = level_;
  int32_t a = 0, c = 0;
  for (int32_t n = 0; n < DEEP; n++) a += coin(k - 1 - n, 2) << n, c += coin(k + n, 1) << n;
  for (int32_t i = -N; i < N; i++) {
    int32_t nu = 0, nv = 0, p = i + a, q = a, x = i + c, y = c;
    for (int32_t n = 0; n < DEEP && (p != q || x != y); n++) {
      if (p != q) {
        const int32_t m = k - 1 - n, big = first(m), o = big ^ turnway((p >> 1) - (q >> 1), m), w = big ^ turnway(0, m);
        nu += ((p & 1) ^ o) - ((q & 1) ^ w);
      }
      if (x != y) {
        const int32_t o = first(k + n);
        nv += ((x & 1) ^ o) - ((y & 1) ^ o);
      }
      p >>= 1, q >>= 1, x >>= 1, y >>= 1;
    }
    nu_[i + N] = (int8_t)nu, nv_[i + N] = (int8_t)nv, way_[i + N] = (uint8_t)turnway(i, k);
  }
  c0_ = coin(k, 1);
  share();
}

static int32_t sooner(int32_t o) { return (o * (8192 - ((o * (5734 - ((1638 * o) >> 12))) >> 12))) >> 12; }  // from 0 to 4096, twice as quick at first, so that the first step of a knob shows

static void tune() {
  const int32_t hold = hold_, l = l_;
  const int32_t a = k_[0] >> 4, b = k_[1] >> 5, c = sooner(k_[2] >> 4), d = sooner(most(0, ((k_[3] >> 4) - 246) * 4096 / 3850));  // 4096 to one, and b 8192
  hold_ = (HELD[a < 0 ? 0 : 1] >> 12) * a, ease_ = ((4096 - ((EASE[a < 0 ? 0 : 1] * mag(a)) >> 12)) * (((4096 - ((EASE[2] * c) >> 12)) * (4096 - ((EASE[3] * d) >> 12))) >> 12)) >> 12;
  const int32_t more = EVEN[0] + (b < 4096 ? (EVEN[1] * b) >> 12 : EVEN[1] + (((EVEN[2] - EVEN[1]) * (b - 4096)) >> 12));
  if (more != more_ || !on_) {
    more_ = more, long_[0] = octaves(4096 - more), long_[1] = octaves(more);
    const int32_t g = more * 4096 / (4096 - more), l = (4096 - more) * 4096 / more;
    pow_[DEEP] = 4096;
    for (int32_t i = 1; i <= DEEP; i++) {
      const int64_t up = ((int64_t)pow_[DEEP + i - 1] * g) >> 12;
      pow_[DEEP + i] = up < 4194304 ? (int32_t)up : 4194304, pow_[DEEP - i] = (pow_[DEEP - i + 1] * l) >> 12;
    }
    share();
  }
  const int32_t w = 2048 - ((LEAN * c) >> 12);
  sn_ = sine(w), cs_ = sine(w + 2048 > 4096 ? 0 : w + 2048), thin_ = d;
  const int32_t r = (c * (CALM + (((4096 - CALM) * least(4096, b)) >> 12))) >> 12, z = (SPIN * r) >> 12, p = sine(2048 - z), q = sine(z);
  if (on_) e_ += hold_ - hold + (int32_t)((int64_t)((e_ - hold) >> 4) * (l_ - l) / l) * 16;  // K1 pulls the sheet itself, and neither K1 nor K2 makes a pair turn sooner or back
  ox_ = (PULL[0] * p - PULL[1] * q) >> 12, oy_ = (PULL[1] * p + PULL[0] * q) >> 12;
  x_ = STILL[0] * 4096 + ASIDE[0][0] * (b - 4096) + ASIDE[1][0] * r, y_ = STILL[1] * 4096 + ASIDE[0][1] * (b - 4096) + ASIDE[1][1] * r;
  grow_ = b < 4096 ? GROW[0] + (((4096 - GROW[0]) * b) >> 12) : 4096 + (((GROW[1] - 4096) * (b - 4096)) >> 12);
}

static void ahead() {  // the pairs have all turned: two across have become two along
  const int32_t a = coin(level_, 2), c = c0_;
  uint8_t way[2 * N];
  for (int32_t i = 0; i < 2 * N; i++) way[i] = way_[i];
  e_ -= l_ * 16, level_++;
  strips();
  for (int32_t i = -N; i < N; i++) for (int32_t j = -N; j < N; j++) {
    const int32_t p = (i + a) >> 1, q = 2 * j + (((i + a) & 1) ^ way[p + N]) - c;
    next_[at(i, j)] = q >= -N && q < N ? kind_[at(p, q)] : fresh(i, j);
  }
  uint8_t* const o = kind_;
  kind_ = next_, next_ = o;
}

void setup() {
  if (!kind_) kind_ = (uint8_t*)PFMem::alloc(4 * N * N);
  if (!next_) next_ = (uint8_t*)PFMem::alloc(4 * N * N);
  seed_ = esp_random();
  on_ = part_ = push_ = e_ = tau_ = hold_ = c0_ = xc_ = yc_ = cs_ = ox_ = oy_ = x_ = y_ = thin_ = n_ = 0, rest_ = 999;
  level_ = 64, ease_ = 4096, more_ = f_ = 2048, long_[0] = long_[1] = l_ = 65536, sn_ = grow_ = 4096;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t o = 0; o < 2; o++) for (int32_t v = 0, a = 0; v < 256; v++) {
    while (v > INK[o][a + 1][0]) a++;
    const int32_t* const c = INK[o][a];
    const int32_t* const e = INK[o][a + 1];
    tone_[256 * o + v] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[256 * o + v] |= (uint32_t)(c[z] + (e[z] - c[z]) * (v - c[0]) / (e[0] - c[0])) << (8 * z - 8);
  }
  for (uint32_t i = 0; i <= 256; i++) {  // 2 to the i 256ths, 16384 to one
    uint32_t v = i < 256 ? 1u << 28 : 1u << 29;
    for (uint32_t z = 0; z < 8; z++) if ((i >> (7 - z)) & 1u) v = ((v >> 13) * ROOTS[z]) >> 2;
    twice_[i] = (uint16_t)((v + 8192) >> 14);
  }
  for (int32_t i = 0; i < 256; i++) glow_[i] = (uint16_t)(65536 * REACH * REACH / (256 * REACH * REACH + 16 * i * i));
  if (!kind_ || !next_) return;
  strips();
  for (int32_t i = -N; i < N; i++) for (int32_t j = -N; j < N; j++) kind_[at(i, j)] = fresh(i, j);
}

void update(float dt, const InputFrame& input) {
  if (!kind_ || !next_) return;
  float* const knob[4] = {&holdK, &slabK, &slantK, &pareK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t);
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE[i]), moved = true;  // as the knobs stand when it starts
  }
  if (moved) tune();
  if (!on_) e_ = hold_ + l_ * 4;
  on_ = 1;
  if (input.btnPressed[2] && rest_ > 600) rest_ = 0;
  push_ = (((TUG >> 12) * (8192 - thin_)) >> 13) * soft(rest_ < 210 ? rest_ * 4096 / 210 : most(0, (600 - rest_) * 4096 / 390));  // a tap draws it long in a few frames, and it goes back within the second
  e_ += (((RATE[0] + ((RATE[1] * ((tau_ * (4096 - tau_)) >> 10)) >> 12)) * ease_) >> 12) * t;  // the sheet gives most while the pairs are turning
  for (int32_t g = 0; g < 9 && e_ - hold_ >= l_ * 16; g++) ahead();
  tau_ = clip(((e_ - hold_) >> 4) * 4096 / l_, 0, 4096);
}

static int32_t wide(int32_t size, int32_t k) {
  const int64_t v = ((int64_t)size * pow_[DEEP + clip(k, -DEEP, DEEP)]) >> 12;
  return v < 4096000 ? (int32_t)v : 4096000;
}
static void lay() {  // where the strips lie, 4096 to an LED
  const int32_t m = twofold((e_ + push_) >> 4), n = 268435456 / m, big = ((4096 + (((4096 - sn_) * WIDER) >> 12)) * grow_) >> 12, u = (((SIZE[0] * m) >> 4) * big) >> 8, v = (((SIZE[1] * n) >> 5) * big) >> 11;
  u_[N] = -(int32_t)(((int64_t)xc_ * u) >> 16), v_[N] = -(int32_t)(((int64_t)yc_ * v) >> 16);
  for (int32_t i = N; i < 2 * N; i++) u_[i + 1] = u_[i] + wide(u, nu_[i]), v_[i + 1] = v_[i] + wide(v, nv_[i]);
  for (int32_t i = N; i > 0; i--) u_[i - 1] = u_[i] - wide(u, nu_[i - 1]), v_[i - 1] = v_[i] - wide(v, nv_[i - 1]);
}

static int32_t pare(int32_t along, int32_t other) {  // how much comes off each end of what is so long one way and so long the other
  const int32_t half = (least(along, 65536) * sn_) >> 13, much = clip(2048 + (other - along) * 9000 / most(1, least(along, other)), 500, 4096);  // all but a line across, an eighth along
  return most(0, half - 60) * ((much * thin_) >> 12) >> 12;
}

static inline int32_t slope(int32_t x, int32_t y) { return (SLOPE[0] * x + SLOPE[1] * y) >> 12; }

static const Pair& pairUp(int32_t i, int32_t j) {  // the pair in strip i whose first is 2j across, and how far it has turned. 64 to an LED from here on
  Pair& c = pair_[n_];
  had_[i * (N + 2) + j] = (uint8_t)(n_ + 1), n_ = least(MOST - 1, n_ + 1);
  const int32_t q = 2 * j - c0_, at0 = ((int32_t)(mix(mix(seed_ ^ 77u, (uint32_t)level_), (uint32_t)(i * 256 + j)) & 4095u) * (4096 - TURNS)) >> 12;  // when it begins to turn
  const int32_t u0 = u_[i], v0 = v_[most(0, q)], w = most(1, (u_[i + 1] - u0) >> 6), h = most(1, (v_[least(2 * N, q + 2)] - v0) >> 6);
  const bool way = way_[i], small = f_ > 2048;
  const int32_t turned = soft(clip((tau_ - at0) * 4096 / TURNS, 0, 4096)), f = small ? 4096 - f_ : f_;
  // the cut, from side to side of the pair as if both were a square: it leaves the first of them the share it had
  const int32_t steep = 2 * turned, m = steep < 4096 ? steep : 8192 - steep;
  int32_t px = 0, py, qx = 4096, qy;
  if (m <= 2 * f) py = f + (m >> 1), qy = f - (m >> 1);
  else py = root((uint32_t)(2 * f * m)), qx = 8192 * f / most(1, py), qy = 0;
  if (steep >= 4096) {
    const int32_t a = px, b = py;
    px = qy, py = qx, qx = b, qy = a;
  }
  if (small) px = 4096 - px, py = 4096 - py, qx = 4096 - qx, qy = 4096 - qy;
  if (way) px = 4096 - px, qx = 4096 - qx;
  px = (px * w) >> 12, qx = (qx * w) >> 12, py = (py * h) >> 12, qy = (qy * h) >> 12;
  // how far a spot is from the cut, below nothing on the side of the first
  int32_t du = qx - px, dv = qy - py;
  while (most(mag(du), mag(dv)) > 8191) du >>= 1, dv >>= 1;
  for (int32_t z = 0; z < 12 && most(mag(du), mag(dv)) < 4096; z++) du *= 2, dv *= 2;
  const int32_t len = most(1, root((uint32_t)most(0, du * du + dv * dv + ((((du * dv) >> 8) * cs_) >> 3))));
  int32_t ea = -dv * sn_ / len, eb = du * sn_ / len, ec = -((ea * px + eb * py) >> 12);
  const int32_t cx = way ? w : 0;  // the corner that is always the first one's
  if (((ea * cx) >> 12) + ec > 0) ea = -ea, eb = -eb, ec = -ec;
  c.u = u0, c.v = v0, c.w = w, c.h = h, c.ea = ea, c.eb = eb, c.ec = ec;
  // the light in each: from its darkest corner to its brightest
  const int32_t ga = slope(px, py), gb = slope(qx, qy);
  int32_t lo[2] = {least(ga, gb), least(ga, gb)}, hi[2] = {most(ga, gb), most(ga, gb)};
  for (int32_t n = 0; n < 4; n++) {
    const int32_t x = n & 1 ? w : 0, y = n & 2 ? h : 0, e = ((ea * x + eb * y) >> 12) + ec, k = slope(x, y);
    if (e <= 32) lo[0] = least(lo[0], k), hi[0] = most(hi[0], k);
    if (e >= -32) lo[1] = least(lo[1], k), hi[1] = most(hi[1], k);
  }
  // it heats up until it turns, and what it had is spent on the turning. The cut burns brightest half way round
  const int32_t end = at0 + TURNS, t = tau_, top = 190 + 66 * at0 / (4096 - TURNS), low = 190 - 46 * (4096 - end) / (4096 - TURNS);
  const int32_t heat = t < at0 ? 190 + (top - 190) * t / at0 : t < end ? top - (((top - low) * soft((t - at0) * 4096 / TURNS)) >> 12) : low + (190 - low) * (t - end) / most(1, 4096 - end);
  const int32_t halfway = at0 + (TURNS >> 1), burn = soft(t < halfway ? t * 4096 / halfway : (4096 - t) * 4096 / (4096 - halfway)), reach = 4096 + (mag(ea) + mag(eb)) * 4096 / sn_, round = (least(w, h) * sn_) >> 13;
  for (int32_t n = 0; n < 2; n++) {
    const int32_t p = kind_[i * 2 * N + clip(q + n, 0, 2 * N - 1)], own = 161 + (int32_t)(mix((uint32_t)p, 9u) & 95u), deep = mag(((ea * (n ? w - cx : cx) + eb * (n ? h : 0)) >> 12) + ec), slim = least(round, deep * 4096 / reach);  // the widest circle that goes in it
    const int32_t warm = (heat * own) >> 8, all = ((((warm + (((255 - warm) * thin_) >> 13)) * most(256 - (least(4096, thin_ * 8) >> 4), clip((slim - 7 - ((38 * thin_) >> 12)) * 6, 0, 256))) >> 8) * (8192 - ((burn * thin_) >> 12))) >> 13, dark = p < DARK ? 4096 - thin_ : 0;  // what is thinner than an LED goes out once there is dark round it, and there a stroke is half as bright in the middle of its turn
    const int32_t base = (((34 + ((142 * thin_) >> 12)) * (4096 - dark) + 4 * dark) >> 12), more = (((162 - ((124 * thin_) >> 12)) * (4096 - dark) + 18 * dark) >> 12);
    c.lo[n] = lo[n], c.span[n] = most(16, hi[n] - lo[n]), c.from[n] = (int16_t)((base * all) >> 8), c.rise[n] = more * all * 256 / c.span[n];
    c.ink[n] = p >= HOT ? 256 : 0, c.flare[n] = (int16_t)(((((FLARE * burn) >> 12) * all >> 8) * (4096 - ((thin_ * 3) >> 2))) >> 12);
    // what is pared off its sides, off its two ends less, so that it is a stroke in the end. While it turns the corner it lies in is kept
    const int32_t own_ = n ? 4096 - f_ : f_, hs = (h * own_) >> 12, ws = (w * own_) >> 12, a0 = pare(w, hs), b0 = pare(hs, w), a1 = pare(ws, h), b1 = pare(h, ws);
    int32_t cu = a0 + (((a1 - a0) * turned) >> 12), cv = b0 + (((b1 - b0) * turned) >> 12), cp = b0 + (((a1 - b0) * turned) >> 12);
    const int32_t off = (mag(ea) * cu + mag(eb) * cv) / sn_ + cp, room = clip(deep - 48, 0, 65535);
    if (off > room) cu = cu * room / off, cv = cv * room / off, cp = cp * room / off;
    c.cu[n] = cu, c.cv[n] = cv, c.cp[n] = cp;
    const int32_t mu = ((cu + 32) * 4096 + sn_ - 1) / sn_, mv = ((cv + 32) * 4096 + sn_ - 1) / sn_;
    c.u0[n] = u0 + mu * 64, c.u1[n] = u0 + (w - mu) * 64 + 63, c.v0[n] = v0 + mv * 64, c.v1[n] = v0 + (h - mv) * 64 + 63;
  }
  return c;
}

static inline const Pair& get(int32_t i, int32_t j) {
  const int32_t n = had_[i * (N + 2) + j];
  return n ? pair_[n - 1] : pairUp(i, j);
}
static inline uint32_t light(const Pair& c, int32_t up, int32_t n, int32_t far) {  // how bright the piece is there, and in which colour
  const int32_t v = least(255, c.from[n] + ((clip(up - c.lo[n], 0, c.span[n]) * c.rise[n]) >> 16));
  return tone_[c.ink[n] + v + (((255 - v) * ((c.flare[n] * glow_[least(255, far >> 4)]) >> 8)) >> 8)];  // the cut fills up what is missing, so its two sides come out alike and no edge sweeps by as a wall
}
static inline int32_t edge(int32_t d) { return clip(d + 32, 0, 64); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  if (!kind_ || !next_) return;
  const int32_t sn = sn_, cs = cs_, c0 = c0_;
  lay();
  for (int32_t i = 0; i < 2 * N * (N + 2); i++) had_[i] = 0;
  n_ = 0;
  const int32_t ox = ox_, oy = oy_, e2x = (ox * cs + oy * sn) >> 12, e2y = (oy * cs - ox * sn) >> 12;  // the way in
  const int32_t ux = -e2y * 4096 / sn, uy = e2x * 4096 / sn, vx = oy * 4096 / sn, vy = -ox * 4096 / sn;
  const int32_t x8 = x_ >> 6, y8 = y_ >> 6, u00 = (x8 * ux + y8 * uy) >> 6, v00 = (x8 * vx + y8 * vy) >> 6;  // where the first LED lies
  const int32_t dg = (SLOPE[0] * ux + SLOPE[1] * vx) >> 6;
  int32_t q = N;
  for (int32_t y = 0; y < H; y++) {
    int32_t u = y * uy - u00, v = y * vy - v00, i = N, j = 0, u0 = 0, u1 = 0, v1 = 0, far = 0, up = 0, de = 0;
    const Pair* now = nullptr;
    for (int32_t x = 0; x < W; x++, u += ux, v += vx, far += de, up += dg) {  // from one LED to the next how far it is from the cut and how bright it is there only go up by so much
      if (!now || u < u0 || u >= u1 || v >= v1) {  // on to the next pair
        while (i < 2 * N - 1 && u_[i + 1] <= u) i++;
        while (i > 0 && u_[i] > u) i--;
        while (q < 2 * N - 1 && v_[q + 1] <= v) q++;
        while (q > 0 && v_[q] > v) q--;
        j = (q + c0) >> 1, now = &get(i, j);
        const int32_t to = 2 * j - c0 + 2, a = (u - now->u) >> 6, b = (v - now->v) >> 6;
        u0 = i ? u_[i] : INT32_MIN, u1 = i < 2 * N - 1 ? u_[i + 1] : INT32_MAX, v1 = to < 2 * N ? v_[to] : INT32_MAX;
        far = now->ea * a + now->eb * b + now->ec * 4096, up = SLOPE[0] * a + SLOPE[1] * b, de = (now->ea * ux + now->eb * vx) >> 6;
      }
      const Pair& c = *now;
      const int32_t n = far > 0 ? 1 : 0, e = mag(far) >> 12;
      uint32_t t;
      if (u >= c.u0[n] && u <= c.u1[n] && v >= c.v0[n] && v <= c.v1[n] && e - 32 >= c.cp[n]) t = light(c, up >> 12, n, e);
      else {
        const int32_t a = (u - c.u) >> 6, b = (v - c.v) >> 6, r = c.w - a, k = c.h - b, su = (least(a, r) * sn) >> 12, sv = (least(b, k) * sn) >> 12, side = least(su, sv), d = least(side, e);
        const int32_t mine = edge(least(least(su - c.cu[n], sv - c.cv[n]), e - c.cp[n]));
        if (!mine && d >= 32) continue;  // in between
        t = mine ? light(c, up >> 12, n, e) : 0;
        uint32_t two = (t & 0xff00ffu) * (uint32_t)mine, one = ((t >> 8) & 255u) * (uint32_t)mine;  // red and blue at once
        if (d < 32) {  // the LED lies half in the next piece
          const Pair* p = &c;
          int32_t g = up >> 12, m = 1 - n, z = e;
          if (side < e) {
            p = su < sv ? (a < r ? &get(most(0, i - 1), j) : &get(least(2 * N - 1, i + 1), j)) : b < k ? &get(i, most(0, j - 1)) : &get(i, least(N, j + 1));
            const int32_t f = (u - p->u) >> 6, l = (v - p->v) >> 6;
            z = ((p->ea * f + p->eb * l) >> 12) + p->ec, m = z > 0 ? 1 : 0, z = mag(z), g = slope(f, l);
          }
          const int32_t its = edge(-d - (side >= e ? p->cp[m] : su < sv ? p->cu[m] : p->cv[m]));
          if (its) {
            const uint32_t w = light(*p, g, m, z);
            two += (w & 0xff00ffu) * (uint32_t)its, one += ((w >> 8) & 255u) * (uint32_t)its;
          }
        }
        t = ((two >> 6) & 0xff00ffu) | ((one >> 6) << 8);
      }
      if (t) PFCanvas::setPixel(x, y, (uint8_t)t, (uint8_t)(t >> 8), (uint8_t)(t >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Superplastic
