// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Path Difference
// Author:  patternflow-lab
// Lineage: original, pattern round 819, sheet 821. Four sheets of light that
//          add up as waves where they lie over one another. From memory
// Twin:    incoming/pattern-study/patterns/path-difference.js (the JavaScript is the source of truth)
//
// The device's copy of Path Difference, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The light of a sheet is what it is across it times what it is along
// it, so a frame works out at most 730 places for each of the four, half an
// LED apart, and not 8192. An LED is then four small waves, each by one number,
// one square and one look into the inks. The bow is worked out at every
// eighth LED of a row. While a front runs over the panel the LEDs under it
// are turned once more. The tables and the sheets are static, 27 KB, and
// nothing is asked of PFMem. The two knobs that cost more as they go up are
// Bow, a little, and none of the others.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PathDifference {
const char* NAME = "Path Difference";
const char* const KNOB_LABELS[4] = {"Far", "Wide", "Lean", "Bow"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = 4, LED = 256, SLOW = 1024;  // lengths go 256 to an LED, and what drifts is kept 1024 times as fine, so that a second's worth of it is a second's worth of 1024ths
constexpr float LOW_[4] = {0.0f, 0.0f, -1.0f, 0.0f}, SPAN[4] = {131072.0f, 32768.0f, 65536.0f, 131072.0f};  // where the four knobs start, and what takes each from there to 131072
constexpr int32_t GLIDE = 136;  // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
constexpr int32_t OPENS = 3300, FIRST[4] = {1700, 900, 1300, 500};  // how long a sheet takes to open, and to close, 1024 to a second, and how far each has come when it is switched on
constexpr int32_t NEXT[2] = {5400, 2600};  // how long until the next one closes, and up to how much longer. They go in turn, so there are always three at least
constexpr int32_t TURN[4] = {0, 2, 1, 3};  // in this order
constexpr int32_t PLACE[4][2] = {{-18, 4}, {-28, 4}, {20, 20}, {27, -4}};  // where the middle of each lies, across it and along it from the middle of the panel, in LEDs
constexpr int32_t STRAY[2] = {4, 14};  // and how far from there, either way, half of this
constexpr int32_t SIDE[4][2] = {{13, 80}, {10, 56}, {7, 74}, {12, 52}}, MORE[4][2] = {{7, 10}, {8, 10}, {5, 10}, {9, 10}};  // from the middle of each to its sides, across it and along it: a broad one that stands, one that lies, a narrow one that stands and another that lies. And up to how much more
constexpr int32_t TILT = 300;  // how far each is turned from the other of its two, 65536 to a turn. The two that stand lean nearly alike, and so do the two that lie, so that they never touch and no more than two sheets meet
constexpr int32_t ROCK[2] = {4600, 3900}, BEAT[2] = {930, 690};  // and the two together rock from side to side, so far and so fast
constexpr int32_t ACROSS = 880, ALONG = 576;  // the places across a sheet and along it that are kept, four to an LED, enough for the panel from corner to corner and for the bow
constexpr int32_t DRIFT[2] = {18, 130};  // how fast they go, across and along, 256 to an LED and a second
constexpr int32_t FINE[2] = {440, 320};  // how broad the threads in them are, 256 to an LED
constexpr int32_t LEAN[2] = {500, 900};  // how far a sheet leans to one side at least, and up to how much more, 1024 to one. Two that lie across one another have lines between them in both their ways at once
constexpr int32_t SWAY = 52;  // and how fast that goes on changing
constexpr int32_t RATE[2] = {15500, 8000};  // how fast the way of each gets longer or shorter, 65536 to a wave and to a second
constexpr int32_t LINES[5] = {0, 1900, 2900, 4600, 7000};  // how much of a wave there is to an LED with a lean of one, for K3 down, a quarter of the way up and so on
constexpr int32_t CROSS[5] = {-1500, -700, 0, 2600, 5200};  // how far the two that stand are turned one way and the two that lie the other, for K3, 65536 to a turn. The more they lean against one another the finer the lines
constexpr int32_t CALM[5] = {1024, 1024, 1024, 640, 360};  // and how much of the rocking is left then, 1024 to all of it, so that they stay leaning
constexpr int32_t RING = 16;  // and how much more to every LED from the middle, so that no line is quite straight
constexpr int32_t BOW[5] = {0, 310, 540, 730, 900};  // how far the sheets bow, K4, 65536 to an LED aside for one LED along
constexpr int32_t FAR[5] = {1024, 2900, 4900, 6900, 9000};  // how many times broader the threads are, K1, 1024 to one
constexpr int32_t SHIFT[5] = {0, 1100, 1700, 2000, 2200};  // how far the sheets have gone toward the middle then, 4096 to all the way
constexpr int32_t SHINE[5] = {4096, 4100, 4200, 4400, 4700};  // and how much more light there is, 4096 to one
constexpr int32_t SHORT[5] = {72, 420, 1024, 1024, 1024}, LONG[5] = {1600, 1300, 1024, 1024, 1024};  // how wide an opening is, and how long, K2, 1024 to one
constexpr int32_t WHOLE[2] = {46, 76}, FILL[5] = {0, 0, 0, 2048, 4096};  // and how much of the way they have gone to this far from the middle then, across and along, in LEDs, 4096 to all of it. Along it is past the panel, and across it leaves some dark beside them. Half of that is squared, so they set off at half the pace and gather it
constexpr int32_t GAIN[5] = {6200, 5000, 4096, 3600, 3000};  // and how much light goes through then
constexpr int32_t KEEP[2][5] = {{1024, 920, 840, 770, 700}, {1024, 1024, 900, 740, 560}};  // how close the lines are then, for K1 and for K2, 1024 to one. They widen with the sheets, and the bow goes with them
constexpr int32_t PUSH[4] = {110000, 90000, 50000, 60000};  // how much of a wave each way gets longer while a knob is turned over its range. So every line sets off in the frame it is turned
constexpr int32_t LIT = 3000;  // and how far from its middle it is brightest, one way or the other, 4096 to its side
constexpr int32_t FALL = 1300;  // how much darker it is as far from there as its side is from its middle, 4096 to black
constexpr int32_t RUSH = 24;  // and no faster than this, 65536 to a wave, 1024 to a second, so that four hands at once do not make them race
constexpr int32_t FRONTS = 4, RUN = 90, GONE = 136, FRONT = 46, KICK = 900;  // as many taps at once, how many LEDs a front goes in a second and how far before it has left the panel, how broad it is, and how much light it carries, 4096 to what is there
constexpr int32_t REACH = 512, SOFT = 256;  // how far in from a side the threads are kept, 64 to one of their breadth, and how far before an LED is too big to show them
constexpr int32_t BLUR = 96;  // the lamp is no point, so they are down to a third this far in, 64 to one of their breadth
constexpr int32_t INK[7][3] = {{0, 0, 0}, {22, 0, 44}, {66, 10, 120}, {60, 84, 200}, {90, 196, 230}, {196, 240, 240}, {244, 252, 255}};  // from no light to all of it

float farK = 0.0f, wideK = 2.0f, linesK = 0.0f, bowK = 0.06f;  // where the Lab opens them

struct Sheet { int32_t age, shut, x, y, w, h, vx, vy, fine, lean, sway, way, rate, lit, turn, side; };  // how old, and how long since it began to close, where it is, across and along, from there to its sides, how fast it goes, its threads, its lean and how that changes, its way and how that changes, where it is brightest, how it is turned and to which side it bows
struct Wave { int16_t re, im; };
struct Turn { int32_t cs, sn, u, v, mid, bow, most; };  // which way it is turned, where its places begin, its middle, and how far it bows, to which side and at most
struct Front { int32_t x, y, out, back, one, all; };
static Sheet g_[N];
static Turn turn_[N];
static Wave across_[N][ACROSS];
static int16_t along_[N][ALONG], wave_[320];
static int16_t cos_[REACH + 2], sin_[REACH + 2], soft_[SOFT + 1];
static uint32_t ink_[1024];
static int32_t k_[4], to_[4], left_[4], hits_[FRONTS], at_[FRONTS][2], on_, part_, wait_, next_, side_, rock_[2];
static uint32_t seed_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t fades(int32_t x) {  // e to the minus x, near enough. 2048 is one going in, and 32768 coming out
  int32_t v = most(0, 32768 - x);
  for (int32_t i = 0; i < 4; i++) v = (v * v) >> 15;
  return v;
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static int32_t five(const int32_t* v, int32_t k) {  // what a knob says, between five places
  const int32_t i = least(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
static uint32_t tone(int32_t i) {  // 256 is one sheet by itself
  const int32_t f = i * 1800 / (i + 640), j = least(5, f >> 8), g = least(256, f - j * 256);
  uint32_t all = 0;
  for (int32_t c = 0; c < 3; c++) all |= (uint32_t)(INK[j][c] + (((INK[j + 1][c] - INK[j][c]) * g) >> 8)) << (8 * c);
  return all;
}

static void sheet(int32_t i) {  // a new one in the place of the old
  Sheet& g = g_[i];
  const int32_t odd = i & 1 ? 1 : -1;
  g.age = g.shut = 0;
  g.x = ((side_ & (1 + (i & 1)) ? -PLACE[i][0] : PLACE[i][0]) * LED + deal(STRAY[0] * LED) - (STRAY[0] * LED) / 2) * SLOW;
  g.y = ((side_ & (2 - (i & 1)) ? -PLACE[i][1] : PLACE[i][1]) * LED + deal(STRAY[1] * LED) - (STRAY[1] * LED) / 2) * SLOW;
  g.w = SIDE[i][0] * LED + deal(MORE[i][0] * LED), g.h = SIDE[i][1] * LED + deal(MORE[i][1] * LED);
  g.vx = deal(DRIFT[0] * 2) - DRIFT[0], g.vy = deal(DRIFT[1] * 2) - DRIFT[1];
  g.fine = FINE[0] + deal(FINE[1]);
  g.lean = (deal(2) * 2 - 1) * SLOW, g.lean *= LEAN[0] + deal(LEAN[1]), g.sway = deal(SWAY * 2) - SWAY;
  g.way = deal(65536) * SLOW, g.rate = odd * (RATE[0] + deal(RATE[1]));
  g.lit = deal(LIT * 2) - LIT;
  g.turn = deal(TILT * 2) - TILT + (i & 1) * 16384, g.side = deal(2) * 2 - 1;
}

static void side(int16_t* o, int32_t n, int32_t start, int32_t c, int32_t from, int32_t r, int32_t fine, int32_t lean, int32_t ring, int32_t way, int32_t lit, int32_t gain) {  // the light of one sheet across it or along it. All of it is this across times this along
  const int32_t one = 4194304 / fine, two = (one * one) >> 14, over = 1048576 / (r + 1536);
  for (int32_t i = 0; i <= n; i += 2) {
    const int32_t at = start + i * 64, x = at - c;
    int32_t re = 0, im = 0;
    for (int32_t e = 0; e < 2; e++) {
      const int32_t d = e ? -r - x : r - x, a = mag(d), u = (a * one) >> 8, j = u >> 8, soft = (a * two) >> 16;
      int32_t p = 8192, q = 8192;
      if (j < REACH && soft < SOFT) {
        const int32_t f = u & 255, k = soft_[soft];
        p += ((cos_[j] + (((cos_[j + 1] - cos_[j]) * f) >> 8)) * k) >> 14, q += ((sin_[j] + (((sin_[j + 1] - sin_[j]) * f) >> 8)) * k) >> 14;
      }
      if ((d < 0) != (e > 0)) re -= p, im -= q;
      else re += p, im += q;
    }
    if (!gain) {  // along it there is only more light or less, and no wave
      o[i] = (re + im) >> 3;
      if (i) o[i - 1] = (o[i - 2] + o[i]) >> 1;  // and halfway between two
      continue;
    }
    const int32_t z = at - from, near = z >> 4, dark = clip(((x * over) >> 8) - lit, -6144, 6144);
    const int32_t t = way + ((lean * z) >> 8) + ((ring * near * near) >> 8), e = (gain * most(1000, 4300 - ((((dark * dark) >> 12) * FALL) >> 12))) >> 12;
    const int32_t sn = wave_[(t >> 8) & 255], cs = wave_[((t >> 8) & 255) + 64];
    o[i * 2] = (((re * cs - im * sn) >> 14) * e) >> 14, o[i * 2 + 1] = (((re * sn + im * cs) >> 14) * e) >> 14;
    if (i) o[i * 2 - 2] = (o[i * 2 - 4] + o[i * 2]) >> 1, o[i * 2 - 1] = (o[i * 2 - 3] + o[i * 2 + 1]) >> 1;
  }
}

static int32_t bent(int32_t d, int32_t bow) {  // how far a sheet has gone aside this far along from its middle, 16384 to an LED
  const int32_t z = clip(d >> 8, -9600, 9600);
  return (((z * z) >> 6) * bow) >> 8;
}

void setup() {
  for (int32_t i = 0; i < REACH; i++) {  // the light beside a straight edge, without the half of it that is there anyway. Two fractions in how far in it is, 65536 to one
    const int64_t n = i;
    const int32_t f = (int32_t)(((4096000 + 59264 * n) * 65536) / (8192000 + 114688 * n + 3104 * n * n)), g = (int32_t)((262144000LL * 65536) / (524288000 + 16965632 * n + 223488 * n * n + 6670 * n * n * n));
    const int32_t a = sine(4 * i * i), b = sine(4 * i * i + 16384), k = fades(2048 * i * i / (BLUR * BLUR));
    cos_[i] = (int16_t)((((f * a - g * b) >> 15) * k + 32768) >> 16), sin_[i] = (int16_t)((((-f * b - g * a) >> 15) * k + 32768) >> 16);
  }
  for (int32_t i = 0; i < SOFT; i++) soft_[i] = (int16_t)(fades(11 * i * i / 40) >> 1);
  for (int32_t i = 0; i < 320; i++) wave_[i] = sine(i * 256);
  for (int32_t i = 0; i < 1024; i++) ink_[i] = tone(i * 2);
  k_[0] = k_[1] = k_[2] = k_[3] = on_ = part_ = next_ = 0, wait_ = 5600;
  for (int32_t i = 0; i < 4; i++) to_[i] = left_[i] = 0;
  for (int32_t h = 0; h < FRONTS; h++) hits_[h] = 0;
  seed_ = esp_random();
  side_ = deal(4);
  for (int32_t i = 0; i < 2; i++) rock_[i] = deal(65536) * SLOW;
  for (int32_t i = 0; i < N; i++) sheet(i), g_[i].age = FIRST[i];
}
void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&farK, &wideK, &linesK, &bowK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  int32_t push = 0;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 131072.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 131072.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 131072), d = to - k_[i];
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (!d) continue;
    const int32_t went = !on_ || t >= left_[i] ? d : d * t / left_[i];
    k_[i] += went, left_[i] -= t;
    if (on_) push += (mag(went) * (PUSH[i] >> 7)) >> 10;
  }
  on_ = 1;
  push = clip(push, -RUSH * t, RUSH * t);
  for (int32_t h = 0; h < FRONTS; h++) if (hits_[h] && (hits_[h] += t) * RUN > GONE * 1024) {  // what it did is there to stay
    hits_[h] = 0;
    for (int32_t i = 1; i < N; i += 2) g_[i].way = (g_[i].way + 32768 * SLOW) & 0x3ffffff;
  }
  if (input.btnPressed[0]) {
    int32_t h = 0;
    while (h < FRONTS - 1 && hits_[h]) h++;
    if (!hits_[h]) {  // its chance is its own, so that the sheets to come are those that would have come
      const uint32_t seed = seed_;
      seed_ = seed ^ (uint32_t)g_[0].way, hits_[h] = 90 + t, at_[h][0] = 24 + deal(16), at_[h][1] = 48 + deal(32), seed_ = seed;
    }
  }
  if ((wait_ -= t) <= 0) {
    g_[TURN[next_]].shut = 1, next_ = (next_ + 1) & 3, wait_ += NEXT[0] + deal(NEXT[1]);
  }
  for (int32_t i = 0; i < 2; i++) rock_[i] = (rock_[i] + BEAT[i] * t) & 0x3ffffff;
  for (int32_t i = 0; i < N; i++) {
    Sheet& g = g_[i];
    g.age = least(OPENS, g.age + t);
    if (g.shut && (g.shut += t) > OPENS) sheet(i);
    g.x += g.vx * t, g.y += g.vy * t, g.lean += g.sway * t;
    g.way = (g.way + g.rate * t + (i & 1 ? push : -push) * SLOW) & 0x3ffffff;
  }
  const int32_t far = five(FAR, k_[0]), shift = five(SHIFT, k_[0]), narrow = five(SHORT, k_[1]), length = five(LONG, k_[1]), half = five(FILL, k_[1]), fill = (half + ((half * half) >> 12)) >> 1, keep = (five(KEEP[0], k_[0]) * five(KEEP[1], k_[1])) >> 10, lines = (five(LINES, k_[2]) * keep) >> 10, bow = (five(BOW, k_[3]) * keep) >> 10, cross = five(CROSS, k_[2]), calm = five(CALM, k_[2]);
  const int32_t gain = (((five(SHINE, k_[0]) * five(GAIN, k_[1])) >> 12) * 2896) >> 12;  // times the root of a half
  for (int32_t i = 0; i < N; i++) {
    const Sheet& g = g_[i];
    const int32_t a = most(0, g.age - g.shut) * 4096 / OPENS, open = (((a * a) >> 12) * (12288 - 2 * a)) >> 12, odd = g.side, turn = g.turn + (i & 1 ? -cross : cross) + ((((sine(rock_[i & 1] >> 10) * ROCK[i & 1]) >> 14) * calm) >> 10);
    const int32_t x = g.x >> 10, y = g.y >> 10, fine = (g.fine * far) >> 10;
    int32_t w = (g.w * narrow) >> 10, h = (g.h * length) >> 10;
    w += ((WHOLE[0] * LED - w) * fill) >> 12, h += ((WHOLE[1] * LED - h) * fill) >> 12, w = (w * open) >> 12;
    // Across and along the way it is turned. A place on the panel is so far along the one and so far along the other, 16384 to an LED
    const int32_t sn = sine(turn), cs = sine(turn + 16384), v0 = least(0, -sn * (W - 1)) + least(0, cs * (H - 1));
    const int32_t wide = mag(cs) * (W - 1) + mag(sn) * (H - 1), tall = mag(sn) * (W - 1) + mag(cs) * (H - 1), cx = ((W - 1) * cs + (H - 1) * sn) >> 7, cy = ((H - 1) * cs - (W - 1) * sn) >> 7;  // and the middle of the panel
    const int32_t ex = cx + ((x * (4096 - shift)) >> 12), ey = cy + ((y * (4096 - shift)) >> 12), mid = ey * 64 - v0;
    const int32_t furthest = least(bent(most(mid, tall - mid), bow), (ACROSS - 4) * 4096 - wide);  // a place on the panel is moved aside so far and no further
    const int32_t u0 = least(0, cs * (W - 1)) + least(0, sn * (H - 1)) - (odd < 0 ? furthest : 0);
    turn_[i] = {cs, sn, u0, v0, mid, bow * odd, furthest};
    side(&across_[i][0].re, ((wide + furthest) >> 12) + 1, u0 >> 6, ex, cx + x, w, fine, (lines * (g.lean >> 10)) >> 10, RING * odd, g.way >> 10, g.lit, gain);
    side(along_[i], (tall >> 12) + 1, v0 >> 6, ey, 0, h, fine, 0, 0, 0, 0, 0);
  }
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  Front fronts[FRONTS];
  int32_t many = 0;
  for (int32_t h = 0; h < FRONTS; h++) {
    if (!hits_[h]) continue;
    const int32_t far = (hits_[h] * RUN) >> 6, near = most(0, far - FRONT * 16), out = (far * far) >> 8, back = (near * near) >> 8;  // from its front to its back, squared
    fronts[many++] = {at_[h][0], at_[h][1], out, back, 1048576 / (out - back + 1), least(4096, far * 18)};
  }
  for (int32_t y = 0; y < H; y++) {
    int32_t row[4][W];  // the light of this row, of the two that stand and of the two that lie
    for (int32_t i = 0; i < 2; i++) {
      const Turn &g = turn_[i], &k = turn_[i + 2];
      const int32_t bow = mag(g.bow);
      const Wave *const a = across_[i], *const c = across_[i + 2];
      const int16_t *const b = along_[i], *const d = along_[i + 2];
      int32_t *re = row[i * 2], *im = row[i * 2 + 1];
      int32_t u = y * g.sn - g.u, v = y * g.cs - g.v, aside = least(bent(v - g.mid, bow), g.most);
      int32_t s = y * k.sn - k.u, t = y * k.cs - k.v, apart = least(bent(t - k.mid, bow), k.most);
      for (int32_t x = 0; x < W; x += 8) {  // eight LEDs at a time go aside as if the bow were straight
        const int32_t next = least(bent(v - g.sn * 8 - g.mid, bow), g.most), after = least(bent(t - k.sn * 8 - k.mid, bow), k.most), step = (next - aside) >> 3, pace = (after - apart) >> 3;
        const int32_t go = g.cs + (g.bow < 0 ? -step : step), gone = k.cs + (k.bow < 0 ? -pace : pace);
        int32_t o = u + (g.bow < 0 ? -aside : aside), l = s + (k.bow < 0 ? -apart : apart);
        for (int32_t n = 0; n < 8; n++) {
          const Wave p = a[o >> 12], q = c[l >> 12];
          const int32_t e = b[v >> 12], f = d[t >> 12];
          *re++ = p.re * e + q.re * f, *im++ = p.im * e + q.im * f;
          o += go, v -= g.sn, l += gone, t -= k.sn;
        }
        u += g.cs * 8, aside = next, s += k.cs * 8, apart = after;
      }
    }
    for (int32_t x = 0; x < W; x++) {
      int32_t p = row[0][x] >> 12, q = row[1][x] >> 12, r = row[2][x] >> 12, m = row[3][x] >> 12;
      for (int32_t h = 0; h < many; h++) {  // where a front passes, the light of the two that lie is turned by half a wave. So what was bright goes black and what was black goes bright. It is turned the way that leads through bright and never through black, or a place halfway between would go out for a moment and come on again
        const Front& s = fronts[h];
        const int32_t l = (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y);
        if (l >= s.out) continue;
        if (l <= s.back) {
          r = -r, m = -m;
          continue;
        }
        const int32_t z = ((((s.out - l) * s.one) >> 8) * s.all) >> 12, f = (((z * z) >> 12) * (12288 - 2 * z)) >> 12, more = 4096 + ((((f * (4096 - f)) >> 10) * KICK) >> 12);
        const int32_t cs = sine(f * 8 + 16384) >> 2, k = clip(r, -30000, 30000), i = clip(m, -30000, 30000);
        const bool ahead = (clip(p, -60000, 60000) >> 3) * (i >> 3) > (clip(q, -60000, 60000) >> 3) * (k >> 3);
        const int32_t sn = ahead ? -(sine(f * 8) >> 2) : sine(f * 8) >> 2;
        r = (((k * cs - i * sn) >> 12) * more) >> 12, m = (((k * sn + i * cs) >> 12) * more) >> 12;
        p = (clip(p, -60000, 60000) * more) >> 12, q = (clip(q, -60000, 60000) * more) >> 12;
      }
      const int32_t re = clip(p + r, -30000, 30000), im = clip(q + m, -30000, 30000);
      const uint32_t c = ink_[least(1023, (re * re + im * im) >> 17)];
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace PathDifference
