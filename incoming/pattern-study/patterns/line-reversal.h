// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Line Reversal
// Author:  patternflow-lab
// Lineage: original, pattern round 812, sheet 814. One gas in front of a lamp
//          and past its edge, and a field that splits its lines. From memory
// Twin:    incoming/pattern-study/patterns/line-reversal.js (the JavaScript is the source of truth)
//
// The device's copy of Line Reversal, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The gas is a row of 96 cells in whole numbers and takes three or four
// steps to a frame. A frame goes column by column. Each line is added up over
// the few LEDs it covers there, and then every LED of the column is one look
// at the edge of the lamp and one at how much gas that is. How a line falls
// off is worked out again only while K2 turns. All of it is static, 15 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LineReversal {
const char* NAME = "Line Reversal";
const char* const KNOB_LABELS[4] = {"Split", "Gas", "Lamp", "Spin"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, -1.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 96, OUT = 16;  // how many cells of gas lie along the slit, one to an LED, and how many of them are off the panel on each side
constexpr int32_t STEP = 10;  // the longest step it takes, 1024 to a second
constexpr int32_t BOLD = 15, MANY = 32;  // so many of the lines are the strong ones, and how many there are. The rest are drawn thinner
constexpr int16_t LINES[MANY][4] = {  // each line: where it lies, LEDs from the top, how far the field moves it, 256 to one, how much light it takes, 256 to one, and where on the way of K2 it comes out, 4096 to all. Some wait above the panel and under it until K4 brings them in
  {112, -256, 560, -900}, {112, 220, 480, -900}, {46, -330, 420, -900}, {46, 260, 380, -900}, {74, 0, 330, 100}, {74, -380, 400, 350}, {74, 310, 400, 450}, {146, -120, 400, 600}, {28, -200, 230, 900}, {28, 210, 230, 1050}, {-16, 100, 330, 1200}, {-40, -120, 400, 700}, {-62, 60, 420, 300}, {172, 90, 420, 500}, {17, -90, 190, 1500},
  {8, 30, 280, 2050}, {57, -30, 340, 2050}, {93, 40, 320, 2090}, {124, 50, 340, 2190}, {81, -50, 280, 2290}, {36, 20, 300, 2390}, {99, 30, 380, 2490}, {66, 45, 260, 2590}, {22, -20, 300, 2690},
  {87, 25, 340, 2790}, {52, -30, 260, 2890}, {118, -45, 280, 2990}, {3, -25, 260, 3090}, {105, 35, 300, 3190}, {40, 25, 280, 3290}, {62, 30, 280, 3390}, {132, 20, 320, 3490},
};
constexpr int32_t WAVE = 196, DAMP = 700, BACK = 500;  // how fast an opening runs along the slit, in LEDs a second times itself, how soon it dies and how hard a line pulls itself together, 1024 to one
constexpr int32_t KNOTS = 2, WIDE = 7, APART = 22, RATE[2] = {9500, 9000};  // where the field gathers, half the width of a knot at least, how far the two stay apart, LEDs, and how soon one is full, 65536 to a second
constexpr int32_t HOLD = 90, STILL = 9, LET = 13, REST = 15000;  // how hard a knot holds the lines, how much it calms them, how hard it shoves the lamp when it lets go, LEDs a second, and how long until the next one starts, 65536 to a second
constexpr int32_t SPLIT[3] = {44, 700, 160}, FULL = 2, SLOW = 400;  // how far the lines open, 16 to an LED: with K1 down, how much more with it up, and how much of that is lost again on the way. With K1 up a line that is open far already opens less, by half at so many times as far as a knot does. And how much time they lose with it up, 1024 to all
constexpr int32_t STAND[5] = {2300, 1250, 2130, 5200, 3900};  // the part of the field that never lets go: how far it opens the lines with K1 up, 4096 to as far as a knot does, how close together its two waves lie, 65536 LEDs to a turn, and how fast they run, one each way
constexpr int32_t KICK = 190000, SPAN = 34, TAPS = 14, PUSH = 210, TIRE = 2;  // how fast a tap opens them, how narrow, how far, LEDs, how long it takes to, 1024 to a second, and how much less it does where they are open already
constexpr int32_t BLOW = 1792, OVER = 5, SMEAR = 4, GUST = 6;  // how fast a gust goes along the slit, 256 to an LED a second, how much faster its crest goes, how it smears, and how far it moves the lines, LEDs
constexpr int32_t SPIN[2] = {3, 66}, RUSH = 900, ROLL = 600, HUB = 14, ROAM = 7, WASH = 3200, SHUT = 2700;  // how far the far ends of the gas would shift the lines with K4 down and up, LEDs, how much more of that comes in the first clicks, 4096 to twice as much, how far from the middle of the gas that takes, 16 to an LED, where that middle is and how far it wanders, how much of the weak lines that washes out, and how much of what opens the others it shuts, 4096 to all
constexpr int32_t HOME = 38, LEAN = 31, ENDS[2] = {73, -12}, BLUR = 16;  // where the lamp ends, how much that edge leans, 256 to one, where it goes with K3 down and up, and how soft it is, 16 to an LED
constexpr int32_t HEAVY[2] = {400, 40};  // the lamp has weight, and the hand on K3 pushes it: how hard, and how soon it is at rest, so that it runs through the clicks and does not stop at each
constexpr int32_t THIN = 150, THICK[2] = {380, 170}, FINE = 440, RISE[2] = {500, 200};  // how thick a line is, 256 to an LED: with K2 down, how much more on the way and how much of that it loses, and how much thinner the weak ones are, 256 to as thick. And how much of K2 a strong one and a weak one take to come out, 4096 to all
constexpr int32_t LAMP[3] = {255, 250, 236}, CUT[3] = {320, 100, 85}, GLOW[3] = {255, 236, 216}, LIT[3] = {190, 42, 20};  // the lamp, how much of its red, green and blue the gas takes, 100 to one, and what the gas gives by itself

float splitK = 0.0f, gasK = 2.0f, lampK = 0.0f, spinK = 0.06f;  // where the Lab opens them

static int32_t b_[N], v_[N], u_[N], uv_[N], d_[N], e_[N];  // how far the lines are open in each cell and how fast that grows, 65536 to one, the same from a tap, and the wind
static int32_t x_[KNOTS], wide_[KNOTS], grow_[KNOTS], rate_[KNOTS], way_[KNOTS], held_[KNOTS];  // the knots
static int32_t open_[N], all_[N], much_[MANY], tau_[H];
static int16_t bell_[1024], body_[1024], flat_[321], curve_[1025], side_[256];
static uint8_t cut_[1536], lit_[1536];
static uint32_t seed_;
static int32_t k_[4], on_, part_, rest_, clock_, tap_, edge_, push_, at_, haul_, shaped_, far_;  // where the lamp ends, 65536 to an LED, and how fast that moves, by itself and then with the hand on it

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
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t root(int32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= (uint32_t)n) r += b;
  return (int32_t)r;
}
static int32_t fade(int32_t x) {  // e to the minus x, 4096 to one, 65536 to all
  const int32_t t = (x * 5909) >> 12, f = t & 4095;
  return t >> 12 > 16 ? 0 : (65536 - ((f * (45426 - ((f * (15743 - ((f * (3638 - ((f * 553) >> 12))) >> 12))) >> 12))) >> 12)) >> (t >> 12);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t turn(int32_t rate) { return (int32_t)(((uint64_t)clock_ * (uint32_t)rate) >> 10) & 65535; }  // where something is that goes round so fast, 65536 to a turn a second
static int32_t reach(int32_t i, int32_t v) {  // where each knob is on its way, 65536 to all
  return i == 1 ? v >> 2 : i == 3 ? (int32_t)((uint32_t)most(0, v - 3932) * 65536u / 61604u) : (v + 65536) >> 1;
}

static void place(int32_t i) {  // where the field gathers next, not where the other is
  for (int32_t z = 0; z < 8; z++) {
    x_[i] = (OUT + 2 + deal(60)) * 256;
    if (mag(x_[i] - x_[1 - i]) > APART * 256) break;
  }
  wide_[i] = WIDE + deal(7), rate_[i] = RATE[0] + deal(RATE[1]), grow_[i] = 0, held_[i] = 1;
  if (deal(10) < 7) way_[i] = -way_[i];
}

static void run(int32_t* b, int32_t* v, int32_t h) {  // an opening goes both ways along the slit, and out at the ends
  for (int32_t x = 1; x < N - 1; x++) v[x] += (((b[x - 1] + b[x + 1] - 2 * b[x]) * WAVE) >> 10) * h - (((((v[x] >> 4) * DAMP) >> 10) * h) >> 6) - (((((b[x] >> 4) * BACK) >> 10) * h) >> 6);
  for (int32_t x = 1; x < N - 1; x++) b[x] += (v[x] * h) >> 10;
  b[0] += ((b[1] - b[0]) * 14 * h) >> 10, b[N - 1] += ((b[N - 2] - b[N - 1]) * 14 * h) >> 10;
}

static void step(int32_t h) {
  clock_ = (clock_ + h) & 0x7fffffff;
  for (int32_t i = 0; i < KNOTS; i++) {
    grow_[i] += (rate_[i] * h) >> 10;
    if (!held_[i]) {
      if (grow_[i] > REST) place(i);
      continue;
    }
    if (grow_[i] > 65536) {
      held_[i] = 0, grow_[i] = 0, push_ += way_[i] * LET * 65536;
      continue;
    }
    const int32_t g = grow_[i] >> 4, to = (((g * g) >> 12) * (8192 - g)) >> 12;  // slow at first and slow at last, 4096 to one
    for (int32_t x = 1; x < N - 1; x++) {
      const int32_t q = mag(x * 256 - x_[i]) / wide_[i];
      if (q >= 700) continue;
      const int32_t f = bell_[q];
      v_[x] += ((((((way_[i] * ((to * f) >> 8) - b_[x]) >> 4) * HOLD) >> 6) * f) >> 12) * h - (((((v_[x] >> 4) * STILL) >> 6) * f) >> 12) * h;
    }
  }
  if (tap_ > 0) for (int32_t x = 1; x < N - 1; x++) uv_[x] += ((((KICK - TIRE * u_[x] - uv_[x]) >> 6) * bell_[least(1023, mag(x - N / 2) * SPAN)]) >> 12) * h;
  tap_ = most(0, tap_ - h);
  run(b_, v_, h), run(u_, uv_, h);
  d_[N - 1] = (sine((turn(15000) + sine(turn(3700))) & 65535) * 9 + sine((turn(9300) + 20000) & 65535) * 7) >> 2;  // the wind comes in at the right and its crests catch up with its hollows
  for (int32_t x = 0; x < N - 1; x++) e_[x] = d_[x] + (((((((d_[x + 1] - d_[x]) >> 2) * (BLOW + ((d_[x] * OVER) >> 8))) >> 6) * h)) >> 10) + (((d_[most(0, x - 1)] + d_[x + 1] - 2 * d_[x]) * SMEAR * h) >> 10);
  for (int32_t x = 0; x < N - 1; x++) d_[x] = e_[x];
  push_ += ((HOME * 65536 - edge_) >> 10) * h - (push_ >> 10) * h;
  edge_ += (push_ >> 10) * h;
}

void setup() {
  seed_ = esp_random();
  k_[0] = k_[1] = k_[2] = 32768, k_[3] = 0;
  on_ = part_ = rest_ = tap_ = push_ = at_ = haul_ = far_ = 0, edge_ = HOME * 65536, shaped_ = -1;
  for (int32_t i = 0; i < N; i++) b_[i] = v_[i] = u_[i] = uv_[i] = d_[i] = e_[i] = open_[i] = all_[i] = 0;
  for (int32_t i = 0; i < 1024; i++) bell_[i] = (int16_t)(fade((i * i) >> 4) >> 4);
  for (int32_t i = 0; i <= 320; i++) flat_[i] = (int16_t)(1048576 / root(65536 + 64 * i * i));
  for (int32_t i = 0; i <= 1024; i++) curve_[i] = (int16_t)(i * 65536 / root((ROLL * ROLL + i * i) * 256));
  for (int32_t i = 0; i < 256; i++) {
    const int32_t f = fade(mag(i - 128) * 4096 / BLUR);
    side_[i] = (int16_t)clip((256 * (i < 128 ? 65536 : f) / (65536 + f) - 128) * 280 / 256 + 128, 0, 256);
  }
  for (int32_t i = 0; i < 512; i++) {
    const int32_t t = i * 4096 / 96, r = (t * root(root(t * 4096) * 4096)) >> 12;
    for (int32_t c = 0; c < 3; c++) cut_[i * 3 + c] = (uint8_t)((LAMP[c] * fade(t * CUT[c] / 100) + 32768) >> 16), lit_[i * 3 + c] = (uint8_t)((GLOW[c] * (65536 - fade(r * LIT[c] / 100)) + 32768) >> 16);
  }
  clock_ = deal(32768) * 256;
  for (int32_t i = 0; i < KNOTS; i++) x_[i] = 0, way_[i] = i ? -1 : 1;
  for (int32_t i = 0; i < KNOTS; i++) place(i), grow_[i] = i ? 20000 : 48000;
  for (int32_t i = 0; i < 500; i++) step(STEP);  // it has been going on before anyone looks
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&splitK, &gasK, &lampK, &spinK};
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = reach(i, PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f)), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  const int32_t still = on_;
  on_ = 1;
  if (input.btnPressed[0]) tap_ = PUSH;
  const int32_t wide = k_[0] >> 6;
  rest_ += t * (1024 - ((((wide * wide) >> 10) * SLOW) >> 10));
  int32_t n = rest_ >> 10;
  rest_ &= 1023;
  for (int32_t i = (n + STEP - 1) / STEP; i > 0; i--) {
    const int32_t h = n / i;
    n -= h, step(h);
  }
  const int32_t k = k_[2] >> 3, home = edge_ >> 8, low = ENDS[0] * 256, top = ENDS[1] * 256, to = (k < 4096 ? low + (((home - low) * k) >> 12) : home + (((top - home) * (k - 4096)) >> 12)) * 256;
  if (!still) at_ = to;
  for (int32_t i = (t + STEP - 1) / STEP, m = t; i > 0; i--) {
    const int32_t h = m / i;
    m -= h, haul_ += ((to - at_) >> 10) * h * HEAVY[0] - (haul_ >> 10) * h * HEAVY[1], at_ += (haul_ >> 10) * h;
  }
}

static void shapes(int32_t k) {  // how a line falls off to both sides, 16 to an LED, and how much of each there is, by K2, 4096 to all
  const int32_t more = (k * k) >> 12, wide = THIN + ((THICK[0] * k - THICK[1] * more) >> 12);
  shaped_ = k, far_ = 0;
  for (int32_t i = 0; i < 1024; i++) {
    body_[i] = (int16_t)((132 * bell_[least(1023, i * 4096 / wide)]) >> 12);
    if (body_[i]) far_ = i;
  }
  for (int32_t i = 0; i < MANY; i++) much_[i] = (LINES[i][2] * clip((k - LINES[i][3]) * 256 / RISE[i < BOLD ? 0 : 1], 0, 256)) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (shaped_ != k_[1] >> 4) shapes(k_[1] >> 4);
  const int32_t k0 = k_[0] >> 4, at = at_ >> 8, k3 = k_[3] >> 4, wide = SPLIT[0] + ((k0 * (SPLIT[1] - ((k0 * SPLIT[2]) >> 12))) >> 12), split = (wide * (4096 - ((k3 * SHUT) >> 12))) >> 12, wash = 4096 - ((k3 * WASH) >> 12);
  const int32_t spin = SPIN[0] * 64 + (((SPIN[1] - SPIN[0]) * ((k3 * (4096 + RUSH - ((k3 * RUSH) >> 12))) >> 12)) >> 6), hub = (OUT + HUB) * 256 + ((sine(turn(5200)) * ROAM) >> 6);
  const int32_t stand = (((k0 * k0) >> 12) * STAND[0]) >> 12, one = turn(STAND[3]), two = turn(STAND[4]);
  for (int32_t c = OUT - 1; c <= OUT + W; c++) {  // how far the lines are open there and how far they have all gone, 256 to an LED
    const int32_t w = (b_[c] >> 4) + ((((sine((c * STAND[1] + one) & 65535) + sine((c * STAND[2] - two) & 65535)) >> 3) * stand) >> 12), o = c * 256 - hub, i = mag(o), j = i >> 4, y = ((curve_[j] + (((curve_[j + 1] - curve_[j]) * (i & 15)) >> 4)) * spin) >> 10;
    open_[c] = ((w * 4096 / (4096 + ((mag(w) * k0) >> 12) / FULL) * split) >> 8) + (((u_[c] >> 4) * TAPS) >> 4), all_[c] = ((d_[c] * GUST) >> 8) + (o < 0 ? -y : y);
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t c = x + OUT;
    memset(tau_, 0, sizeof(tau_));  // how much gas the light meets there, 96 to where a little more than a third is left
    for (int32_t l = 0; l < MANY; l++) {
      const int32_t q = l < BOLD ? much_[l] : (much_[l] * wash) >> 12, moves = LINES[l][1];
      if (!q) continue;
      const int32_t y = LINES[l][0] * 16 + ((((open_[c] * moves) >> 8) + all_[c]) >> 4), i = least(320, mag((((open_[c + 1] - open_[c - 1]) * moves) >> 8) + all_[c + 1] - all_[c - 1]) >> 4), by = l < BOLD ? flat_[i] : (flat_[i] * FINE) >> 8;  // 16 to an LED, and how steep it is there, so that it stays as thick
      const int32_t r = least(640, far_ * 4096 / by), z = least(H - 1, (y + r) >> 4);
      for (int32_t j = most(0, (y - r + 15) >> 4); j <= z; j++) tau_[j] += (body_[(mag(j * 16 - y) * by) >> 12] * q) >> 8;
    }
    for (int32_t y = 0; y < H; y++) {
      const int32_t e = side_[clip((x * 256 - at + (y - 64) * LEAN) >> 4, -128, 127) + 128], g = 256 - e;
      const uint8_t *const p = cut_ + least(511, tau_[y]) * 3, *const s = lit_ + least(511, tau_[y]) * 3;
      PFCanvas::setPixel(x, y, (uint8_t)((p[0] * e + s[0] * g) >> 8), (uint8_t)((p[1] * e + s[1] * g) >> 8), (uint8_t)((p[2] * e + s[2] * g) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace LineReversal
