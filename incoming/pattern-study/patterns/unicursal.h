// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Unicursal
// Author:  patternflow-lab
// Lineage: original, pattern round 820, sheet 822. One closed line through
//          every place on the panel, and twelve lights on it. From memory
// Twin:    incoming/pattern-study/patterns/unicursal.js (the JavaScript is the source of truth)
//
// The device's copy of Unicursal, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame walks the line of 2048 cells once, and up to 180 of the 512
// posts are asked to take another rail. Where the panel lies over the cells is
// worked out at 153 places when the first or the second knob moves, and the
// LEDs between go by adding. An LED then reads how far its cell is behind a
// light and looks into the inks. Where the line turns and where the seam runs
// it takes a few multiplications more, and a dark LED takes none. So Long is
// the knob that costs more as it goes up. The tables and the line are static,
// 22 KB, and nothing is asked of PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Unicursal {
const char* NAME = "Unicursal";
const char* const KNOB_LABELS[4] = {"Bend", "Stand", "Long", "Thin"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr int32_t NX = 16, NY = 32, NODES = NX * NY, SX = NX * 2, SY = NY * 2, CELLS = SX * SY, ONE = 4096;  // the posts, across and down, and four cells round each. Whatever leaves on one side comes in on the other. 4096 to a cell
constexpr float LOW_[4] = {-1.0f, 0.0f, -1.0f, -1.0f}, SPAN[4] = {65536.0f, 32768.0f, 65536.0f, 32768.0f};  // where the four knobs start, and what takes each from there to 131072
constexpr int32_t GLIDE = 136;  // how long the picture takes from one click of a knob to the next, 1024 to a second. It sets off in the frame the knob moves and goes at one speed all the way, so a hand that goes on turning meets no steps
constexpr int32_t HEADS = 12;  // as many lights
constexpr int32_t MIX = 14000, TIES = 4000, MOST = 180;  // how often a post is asked to let go of its rail before the first frame, then in a second, and in one frame at most
constexpr int32_t LONG = 16;  // how many cells stay lit behind a light with K3 down. It is twice as many at every sixth of the way up
constexpr int32_t ACROSS[5] = {620, 800, 1000, 1140, 1255}, DOWN[5] = {1255, 1140, 1000, 800, 620};  // how much of a cell an LED is across and down in the middle of the panel, for K2 down, a quarter of the way up and so on
constexpr int32_t UPRIGHT[5] = {-26000, -5000, 1000, 18000, 28000}, ZONES = 15360, DRIFT = 1100;  // how much rather a post takes a rail up or down than one to the side then, how much of that hangs on where it is, and how fast that drifts
constexpr int32_t BEND[5] = {0, 5800, 11000, 15200, 18600}, SLACK = 2600;  // 2^20 over how many LEDs off the middle the point is that the panel is bent round, K1. From SLACK down it stays there, and the bend is laid over the straight panel by less and less
constexpr int32_t BIG[5] = {4096, 4000, 3900, 3700, 3500};  // and how much of a cell an LED is then, 4096 to one
constexpr int32_t ROLL[5] = {0, 1900, 3100, 3800, 4200};  // and how far the line has gone round the point then, 256 to an LED, so that every place moves from the first click on
constexpr int32_t LEAN[2] = {3850, 1401};  // which way the point lies, a twentieth of a turn up from the left, 4096 to one
constexpr int32_t WIDE[5] = {5300, 3960, 2700, 1600, 800};  // how broad the line is, K4, 4096 to its place. Past that the seam goes too
constexpr int32_t PACE = 88, PULL = 7, SLOW = 26, FAST = 290, LAZY = 460, CALM = 1500, RUSH = 200;  // how fast the lights go, 4 to a cell and a second, how much the weight of the lit line does to that, the slowest and the fastest, how long they take to get there, how long they hurry after K2, and how much faster they can go while K3 is turned up
constexpr int32_t KICK = 80, FRONTS = 3, AGAIN = 720;  // what a tap adds to that, how many taps there is room for, and how soon one more only adds speed, 1024 to a second
constexpr int32_t RUN = 300, GONE = 330, RISE = 50, FALL = 110, SHOWS = 620;  // how many cells a second its light runs, how far it gets, how many cells it takes to come and to go, and how far behind a light it can still bring the line back
constexpr int32_t INK[5][3] = {{0, 0, 0}, {66, 0, 22}, {214, 14, 22}, {255, 112, 48}, {255, 238, 204}};  // from dark to where a light is

float bendK = 0.0f, standK = 2.0f, longK = 0.0f, thinK = 0.06f;  // where the Lab opens them

static int16_t up_[NODES], glow_[CELLS], head_[HEADS], front_[HEADS], gap_[HEADS];  // the post each one hangs on, the light of the taps, where the lights are, the cells they are just coming into, and how far those are behind the next light
static uint16_t cell_[CELLS];  // two bits for the way the line comes into a cell and two for the way it goes out. Eleven say how many cells behind a light it is, and the top one is set while a light is in it
static uint8_t ways_[NODES];
static int32_t k_[4], to_[4], left_[4], was_[2], on_, part_, pos_, pace_, pull_, owed_, drift_, lean_, calm_, lit_, size_[2], hits_[FRONTS], at_[FRONTS], busy_;
static int32_t ln_[1025], arc_[513], one_[130], x_[153], y_[153];
static uint32_t ink_[1024], seed_;

// What a step to the right, down, to the left and up adds to a cell, how much it goes down, and how far into the cell the line is then, from how far right and how far down that is
constexpr int32_t SIDEWAYS[4] = {1, 0, SX - 1, 0}, ALONG[4] = {0, SX, 0, CELLS - SX}, FALLS[4] = {0, 1, 0, -1};
constexpr int32_t ONX[4] = {1, 0, -1, 0}, ONY[4] = {0, 1, 0, -1}, FROM[4] = {0, 0, 4095, 4095};

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t five(const int32_t* v, int32_t k) {  // what a knob says, between five places
  const int32_t i = least(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
static int32_t behind(int32_t k) {  // how far the light lasts behind each of the twelve, 4096 to a cell
  const int32_t e = k * 6, f = (e & 131071) >> 5;
  return (LONG * (4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12))) << (e >> 17);
}
static uint32_t tone(int32_t i) {  // 1023 is where a light is
  const int32_t f = (i * 3 + ((i * i * 2) >> 10)) / 5 + 1, j = least(3, f >> 8), g = least(256, f - j * 256);
  uint32_t all = 0;
  for (int32_t c = 0; c < 3; c++) all |= (uint32_t)(INK[j][c] + (((INK[j + 1][c] - INK[j][c]) * g) >> 8)) << (8 * c);
  return all;
}
static inline int32_t beside(int32_t a, int32_t d) {  // the post next to this one. 0 is right, 1 down, 2 left and 3 up
  return d & 1 ? (a + (d == 1 ? NX : NODES - NX)) & (NODES - 1) : (a & ~(NX - 1)) | ((a + (d ? NX - 1 : 1)) & (NX - 1));
}
static inline int32_t next(int32_t k, int32_t d) {  // the cell next to this one
  return ((k + SIDEWAYS[d]) & (SX - 1)) | ((k + ALONG[d]) & (CELLS - SX));
}
static inline int32_t cell(int32_t a, int32_t q) {  // the four cells round a post, clockwise from the upper left
  return ((a >> 4) * 2 + (q >> 1)) * SX + (a & 15) * 2 + ((q ^ (q >> 1)) & 1);
}
static inline int32_t back(int32_t k) { return (cell_[k] >> 4) & 2047; }
static void lay(int32_t a) {  // which way the line comes into the four cells round this post, and which way it goes out. It keeps the post on its right, and follows a rail wherever there is one
  for (int32_t q = 0; q < 4; q++) {
    const int32_t l = (q + 3) & 3;
    uint16_t& c = cell_[cell(a, q)];
    c = (uint16_t)((c & ~15) | (((ways_[a] >> ((q + 2) & 3)) & 1) ? q : l) | ((((ways_[a] >> l) & 1) ? l : q) << 2));
  }
}
static void tie(int32_t dark) {  // one post lets go of the rail it hangs on and takes another. The rails never close a ring and never leave a post out, so the line round them is always one
  const int32_t a = deal(NODES);
  const bool level = deal(32768) - 16384 < ((sine(((a >> 4) << 11) + (drift_ >> 10)) * ZONES) >> 14) - lean_;
  const int32_t d = (level ? 0 : 1) | (deal(2) << 1), b = beside(a, d), o = up_[a];
  if (o < 0 || ((ways_[a] >> d) & 1)) return;
  if (dark >= 0) for (int32_t q = 0; q < 4; q++) if (back(cell(a, q)) < dark || back(cell(b, q)) < dark || back(cell(o, q)) < dark) return;
  for (int32_t p = b; p >= 0; p = up_[p]) if (p == a) return;
  int32_t e = 0;
  while (beside(a, e) != o) e++;
  ways_[a] ^= (1 << e) | (1 << d), ways_[o] ^= 1 << (e ^ 2), ways_[b] ^= 1 << (d ^ 2), up_[a] = (int16_t)b;
  if (dark >= 0) lay(a), lay(b), lay(o);
}
static void begin() {  // the first line, laid as the second knob stands
  for (int32_t i = 0; i < MIX; i++) tie(-1);
  for (int32_t a = 0; a < NODES; a++) lay(a);
  for (int32_t h = 0, k = 0, n = 0; h < HEADS; h++) {
    for (const int32_t to = h * CELLS / HEADS + deal(120); n < to; n++) k = next(k, (cell_[k] >> 2) & 3);
    head_[h] = (int16_t)k;
  }
}
static void walk(int32_t lit) {  // once round the whole line, backward, to say how far behind a light every cell is
  for (int32_t h = 0; h < HEADS; h++) cell_[head_[h]] |= 32768;
  int32_t n = 0, pull = 0, k = head_[0], c = cell_[k];
  for (int32_t i = 0, j = 0; i < CELLS; i++) {
    const int32_t d = c & 15, p = next(k, (d & 3) ^ 2), e = cell_[p];
    if (n < lit) pull += FALLS[d >> 2] * (lit - n);  // where it goes down it pulls, and where it goes up it holds back
    if ((e & 32768) || i == CELLS - 1) front_[j] = (int16_t)k, gap_[j++] = (int16_t)(n + 1), n = 0;  // the cell a light is just coming into, and how far that is behind the next one. The walk ends at the light it set out from
    else n++;
    cell_[k] = (uint16_t)(n << 4 | d), k = p, c = e;
  }
  pull_ = pull * 16 / lit;
}
static void shine() {  // the light of the taps, which runs along the line both ways from where it was let in
  memset(glow_, 0, sizeof(glow_));
  for (int32_t h = 0; h < FRONTS; h++) {
    if (!hits_[h]) continue;
    const int32_t n = (hits_[h] * RUN) >> 10, all = clip((GONE - n) * 8192 / GONE, 0, 4096);
    for (int32_t e = n, k = at_[h], l = k; e > 0; e--) {
      if (e < RISE + FALL) {
        const int32_t g = ((e < RISE ? e * 4096 / RISE : (RISE + FALL - e) * 4096 / FALL) * all) >> 12;
        glow_[k] = (int16_t)most(glow_[k], g), glow_[l] = (int16_t)most(glow_[l], g);
      }
      k = next(k, (cell_[k] >> 2) & 3), l = next(l, (cell_[l] & 3) ^ 2);
    }
  }
}
static int32_t log_(int32_t v) {  // 4194304 to one
  const int32_t e = 31 - __builtin_clz((uint32_t)v);
  const uint32_t m = (uint32_t)v << (31 - e);
  const int32_t i = (m >> 21) & 1023, f = (m >> 9) & 4095;
  return e * 2907270 + ln_[i] + (((ln_[i + 1] - ln_[i]) * f) >> 12);
}
static int32_t arc(int32_t y, int32_t x) {  // the angle, 4194304 to one. x is never below zero
  const int32_t a = mag(y);
  const bool turn = a > x;
  const int32_t f = (int32_t)(((int64_t)least(a, x) << 19) / most(most(a, x), 1)), i = f >> 10;
  const int32_t v = arc_[i] + (((arc_[least(512, i + 1)] - arc_[i]) * (f & 1023)) >> 10), r = turn ? 6588397 - v : v;
  return y < 0 ? -r : r;
}

void setup() {
  for (int32_t i = 0, v = 0; i <= 1024; i++) ln_[i] = (v + 128) >> 8, v += (int32_t)(2147483648u / (uint32_t)(2048 + 2 * i + 1));
  for (int32_t i = 0, v = 0; i <= 512; i++) arc_[i] = (v + 128) >> 8, v += (int32_t)((1LL << 41) / (1048576 + (2 * i + 1) * (2 * i + 1)));
  for (int32_t i = 0; i < 130; i++) one_[i] = 1048576 / (i * 64 + 32);
  for (int32_t i = 0; i < 1024; i++) ink_[i] = tone(i);
  k_[0] = k_[1] = k_[2] = k_[3] = on_ = part_ = pos_ = pull_ = owed_ = lean_ = calm_ = lit_ = busy_ = 0, pace_ = PACE, size_[0] = size_[1] = 1000;
  for (int32_t i = 0; i < 4; i++) to_[i] = left_[i] = 0;
  for (int32_t h = 0; h < FRONTS; h++) hits_[h] = at_[h] = 0;
  memset(cell_, 0, sizeof(cell_)), memset(ways_, 0, sizeof(ways_)), memset(glow_, 0, sizeof(glow_));
  seed_ = esp_random();
  drift_ = deal(65536) * 1024;
  for (int32_t a = 0; a < NODES; a++) up_[a] = (int16_t)(a >= NX ? a - NX : a - 1);
  for (int32_t a = 1; a < NODES; a++) for (int32_t d = 0; d < 4; d++) if (beside(a, d) == up_[a]) ways_[a] |= 1 << d, ways_[up_[a]] |= 1 << (d ^ 2);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &standK, &longK, &thinK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 131072.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 131072.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 131072), d = to - k_[i];
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    k_[i] += !on_ || t >= left_[i] ? d : d * t / left_[i], left_[i] = most(0, left_[i] - t);
  }
  const int32_t k1 = k_[0], k2 = k_[1], far = behind(k_[2]), lit = (far + 4095) >> 12;
  const bool same = on_ && k1 == was_[0] && k2 == was_[1];
  was_[0] = k1, was_[1] = k2;
  lean_ = five(UPRIGHT, k2);
  if (!on_) begin(), walk(lit), calm_ = k2, lit_ = far;
  on_ = 1;
  int32_t busy = 0;
  for (int32_t h = 0; h < FRONTS; h++) if (hits_[h]) {
    if ((hits_[h] += t) * RUN > GONE * 1024) hits_[h] = 0;
    else busy = 1;
  }
  if (input.btnPressed[1]) {
    int32_t h = 0, young = 0;
    for (int32_t i = 0; i < FRONTS; i++) if (hits_[i] && hits_[i] < AGAIN) young = 1;
    while (h < FRONTS - 1 && hits_[h]) h++;
    if (!young && !hits_[h]) {  // its chance is its own, so that the line to come is the one that would have come
      const uint32_t seed = seed_;
      const int32_t y = 26 + deal(12), x = 13 + deal(6);
      hits_[h] = 70 + t, at_[h] = y * SX + x, seed_ = seed, busy = 1;
    }
    pace_ = least(FAST, pace_ + KICK);
  }
  if (!busy) {  // where no light has been for a while. It waits while the light of a tap is there to see it
    owed_ = least(MOST * 1024, owed_ + t * TIES);
    for (; owed_ >= 1024; owed_ -= 1024) tie(lit + 7);
  }
  calm_ += (k2 - calm_) * t / (t + CALM);  // while the second knob is ahead of the line, the lights run and lay it anew
  pace_ += (clip(PACE + ((pull_ * PULL) >> 4) + (mag(k2 - calm_) >> 7), SLOW, FAST) - pace_) * t / (t + LAZY);
  pos_ += pace_ * t + clip(far - lit_, 0, RUSH * t), lit_ = far;  // while the third knob goes up a light lasts longer because it runs ahead, as far as it can
  for (; pos_ >= ONE; pos_ -= ONE) for (int32_t h = 0; h < HEADS; h++) head_[h] = (int16_t)next(head_[h], (cell_[head_[h]] >> 2) & 3);
  drift_ = (drift_ + t * DRIFT) & 0x3ffffff;
  walk(lit);
  busy_ = busy;
  if (busy) shine();
  if (same) return;
  // Where the panel lies over the cells, every eight LEDs, whenever one of the two knobs that say so has moved. The bend is the logarithm of how far it is from the point and the angle round it, so squares stay squares
  const int32_t big = five(BIG, k1), wide = (five(ACROSS, k2) * big) >> 12, tall = (five(DOWN, k2) * big) >> 12, bend = five(BEND, k1), roll = five(ROLL, k1), mix = least(4096, bend * 4096 / SLACK), r = 268435456 / most(bend, SLACK);  // 256 to an LED
  size_[0] = wide, size_[1] = tall;
  const int32_t home = log_((r >> 2) * (r >> 2));
  for (int32_t j = 0, i = 0; j < 17; j++) for (int32_t l = 0; l < 9; l++, i++) {
    const int32_t x = (l * 8 - 32) * 256 + 128, y = (j * 8 - 64) * 256 + 128;
    int32_t p = (x * LEAN[0] + y * LEAN[1]) >> 12, q = (y * LEAN[0] - x * LEAN[1]) >> 12;
    if (mix) {
      const int32_t g = most(1, r + p), m = (int32_t)(((int64_t)r * (log_(most(1, (g >> 2) * (g >> 2) + (q >> 2) * (q >> 2))) - home)) >> 23), n = (int32_t)(((int64_t)r * arc(q, g)) >> 22);
      p += ((m - p) * mix) >> 12, q += ((n - q) * mix) >> 12;
    }
    q += roll;
    x_[i] = ((((p * LEAN[0] - q * LEAN[1]) >> 12) * wide) >> 8) + 16 * ONE, y_[i] = ((((p * LEAN[1] + q * LEAN[0]) >> 12) * tall) >> 8) + 32 * ONE;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t ph = pos_, whole = behind(k_[2]), lit = (whole + 4095) >> 12, inv = 1023 * 65536 / (whole >> 4);
  const int32_t half = five(WIDE, k_[3]) >> 1, show = 1023 * 256 / SHOWS, all = SHOWS * ONE;
  const bool busy = busy_;
  for (int32_t y = 0; y < H; y++) {
    const int32_t j = (y >> 3) * 9, f = y & 7;
    for (int32_t b = 0; b < 8; b++) {
      const int32_t i = j + b, xl = x_[i] * 8 + (x_[i + 9] - x_[i]) * f, xr = x_[i + 1] * 8 + (x_[i + 10] - x_[i + 1]) * f, yl = y_[i] * 8 + (y_[i + 9] - y_[i]) * f, yr = y_[i + 1] * 8 + (y_[i + 10] - y_[i + 1]) * f;
      int32_t px = xl >> 3, py = yl >> 3;
      const int32_t dx = (xr - xl) >> 6, dy = (yr - yl) >> 6, e0 = mag(dx) * 4096 / size_[0], e1 = mag(dy) * 4096 / size_[1], led = most(e0, e1) + (least(e0, e1) >> 2);  // how much finer or broader than in the middle it is here
      const int32_t ax = most(64, (led * size_[0]) >> 12), ay = most(64, (led * size_[1]) >> 12), cut[2] = {1048576 / ax, 1048576 / ay}, wide[2] = {most(half, (ax * 5) >> 3), most(half, (ay * 5) >> 3)};
      const int32_t clear[2] = {wide[0] - (524287 + cut[0]) / cut[0], wide[1] - (524287 + cut[1]) / cut[1]};  // nearer to the middle of the line than this there is nothing of the seam
      for (int32_t n = 0; n < 8; n++, px += dx, py += dy) {
        const int32_t k = ((py >> 12) & 63) * SX + ((px >> 12) & 31), e = cell_[k], behind = e >> 4, glow = busy ? glow_[k] : 0;
        if (behind > lit && !glow) {
          PFCanvas::setPixel(b * 8 + n, y, 0, 0, 0);
          continue;
        }
        const int32_t u = px & 4095, v = py & 4095, di = e & 3, go = (e >> 2) & 3, p = FROM[di] + u * ONX[di] + v * ONY[di];  // how far into the cell the line has come here
        int32_t c = p, side, a = (di & 1) ^ 1;
        if (di == go) side = mag((di & 1 ? u : v) - 2048);
        else {  // round a corner it is how far it has come against how far it still has to go
          const int32_t q = 4095 - (FROM[go] + u * ONX[go] + v * ONY[go]);
          c = least(4095, (p * one_[(p + q) >> 6]) >> 8), side = mag(most(p, q) - 2048), a = (p > q ? di : go) & 1;
        }
        int32_t l = behind * ONE + ph - c;  // how far behind a light it is
        if (l < 0) {
          int32_t j = 0;
          while (j < HEADS - 1 && front_[j] != k) j++;
          l += gap_[j] * ONE;
        }
        int32_t w = l < whole ? 1023 - (((l >> 4) * inv) >> 16) : 0;
        if (glow && l < all) {
          const int32_t g = 1023 - (((l >> 4) * show) >> 16);
          if (g > w) w += ((g - w) * glow) >> 12;
        }
        uint32_t o = ink_[w];
        if (side > clear[a]) {  // and the seam beside it
          const uint32_t m = (uint32_t)clip((((wide[a] - side) * cut[a]) >> 12) + 128, 0, 256);
          o = ((((o & 0xff00ff) * m) >> 8) & 0xff00ff) | ((((o & 0xff00) * m) >> 8) & 0xff00);
        }
        PFCanvas::setPixel(b * 8 + n, y, (uint8_t)o, (uint8_t)(o >> 8), (uint8_t)(o >> 16));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Unicursal
