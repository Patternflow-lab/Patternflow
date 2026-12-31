// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Added Mass
// Author:  patternflow-lab
// Lineage: original, pattern round 808, sheet 810. Dots that push one another
//          off, and two blades nobody sees that go through them. From memory
// Twin:    incoming/pattern-study/patterns/added-mass.js (the JavaScript is the source of truth)
//
// The device's copy of Added Mass, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Some four hundred and sixty dots in whole numbers, one step to a
// frame. They are sorted into cells as wide as they feel each other, so each
// is held against about a dozen others and not against all of them, and a
// square root is a look at a table. A blade is skipped by its box before
// anything is worked out about it. A stroke is drawn from the places its dot
// was in a quarter of a second apart, so most are two or three straight
// pieces. What is read once a step lies in 26 KB from PFMem in setup(), and
// what is read over and over is static, 26 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace AddedMass {
const char* NAME = "Added Mass";
const char* const KNOB_LABELS[4] = {"Whirl", "Push", "Wires", "Blades"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {0.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 456, RIM = 3, BW = W + 2 * RIM, BH = H;  // how many dots there are, and the box they are in, which reaches a little past the panel on both sides and ends there in walls. What leaves it at the top comes in at the bottom
constexpr int32_t WALL = 700;  // how hard the walls push back
constexpr int32_t STEP = 138;  // the longest step they take, 4096 to a second
constexpr int32_t KEPT = 8, EVERY = 1100;  // how many of the places it has been are kept of each, and how long there is from one to the next
constexpr int32_t REACH = 1600, CELLS = 232;  // how far off two of them feel each other, 256 to an LED, and the cells they are sorted into
constexpr int32_t WIRES = 20, TAUT = 6, GIVE = 2800;  // how many wires they are threaded on with K3 up, how hard they are held there, and how much of what would push them off goes, 4096 to all
constexpr int32_t HARD = 1075, EASE = 400, FAST[2] = {11264, 28160};  // how hard they push each other off, how soon they come to rest and the fastest they may go, 256 to an LED a second, by themselves and just after a hand
constexpr int32_t WARM = 8, BLUNT = 77;  // how soon their light follows, and how much of it comes from the blades
constexpr int32_t BIG = 2, SMALL = 9, M = BIG + SMALL;  // the two long blades and the short ones that take their place with K4 up
constexpr int32_t DRIFT[8][2] = {{78000, 42}, {106500, 22}, {91500, 20}, {72000, 20}, {75000, 0}, {-64500, 0}, {124500, 6000}, {100500, 6000}};  // how the two go up and down together, how they part, how each goes across, how each turns and how unevenly: how fast, 65536 to a sixteenth of a turn a second, and how far, LEDs or 65536 to a turn
constexpr int32_t LONG[2] = {1600, 1400}, TAPER = 200, FLEX[2] = {67000, 56000}, BEND = 500;  // half the length of each, 64 to an LED, how it thins toward its ends, 1024 to all, and how fast and how far it bends
constexpr int32_t SHORT = 160, SLIM = 3100, PASS = 88000, SWAY = 5;  // half the length of a short one, how thick it is, 4096 to as thick as a long one, how fast they go, down the middle and up on both sides, and how far they go across
constexpr int32_t SEAT[9][2] = {{2240, 0}, {747, 4096}, {3733, 1365}, {2240, 5461}, {747, 1365}, {3733, 6826}, {2240, 2731}, {747, 6826}, {3733, 4096}};  // where each of them starts from, 64 to an LED
constexpr int32_t HOLE[3] = {-256, 160, 520}, SOFT = 576, PUSH = 250;  // how thick they are with K2 down, a quarter of the way up and how much more for each quarter after that, and how far beyond that they are felt and how hard
constexpr int32_t GROW = 2150, DRAWS = 18, PULL = 405, FAR[2] = {4096, 2048};  // how hard they draw the dots in with K2 down, and how far off the hand is felt, 64 to an LED, from a long one and from a short one
constexpr int32_t WHIRL = 2000, ROUND[2] = {2560, 1300}, SHUT = 3600, TWIST = 1800;  // how hard they drag the dots round with K1 up, how far off, how much of the hole that closes, 4096 to all, and how far they take them round while it turns
constexpr int32_t MOVE = 128, THROW = 90;  // how much of what the hand does is in the place of a dot at once, and how much is in its speed, 256 to all
constexpr int32_t SHOVE = 420, RISE = 1900, SWELL = 1200, FALL = 4000;  // how far a tap pushes, how long it takes to and how long that takes to go
constexpr int32_t OPEN[2] = {1720, 800}, DASH[2] = {250, 70};  // how much of its way each is drawn with, 4096 to a second, and how much more with K1 up. With K3 up each is a level dash instead, so far to each side, 64 to an LED
constexpr int32_t CALM = 36;  // the light of one that nothing presses, 256 to all
constexpr int32_t ACROSS = BW + 8;  // a row of what is drawn, which has room for the strokes at the walls
constexpr int32_t INK[5][3] = {{0, 0, 0}, {0, 60, 42}, {16, 144, 100}, {150, 232, 190}, {255, 255, 246}};

float whirlK = 0.0f, pushK = 2.0f, wiresK = 0.0f, bladesK = 0.06f;  // where the Lab opens them

struct Kept {  // what is read once a step
  int16_t hx[N * KEPT], hy[N * KEPT];  // where each has been, 64 to an LED
  int32_t x[N], y[N], vx[N], vy[N], l[N];  // where each is, 4096 to an LED, how fast it goes and how hard it is pressed
  int16_t who[N];  // which one is where in the order of the cells
  uint32_t ink[256];
};
static Kept* keep_ = nullptr;
static int32_t px_[N], py_[N], ax_[N], ay_[N], p_[N];  // the same in the order of the cells they are in
static int16_t f_[1024], roots_[1024], first_[CELLS], kern_[256];
static uint8_t b_[ACROSS * H];
static uint32_t seed_;
static int32_t k_[4], on_, part_, left_, clock_, tap_, up_, since_, now_, fast_, sum_, pull_, rows_, stir_, tick_;
static int32_t at_[M][5], thick_[M], grow_[M], half_[M], whole_[M], draw_[M], spin_[M];  // where each blade is, how it lies and bends, how thick, how much thicker than a step ago, how long, how much of it there is, 4096 to all, and how hard it draws them in and drags them round
static int32_t beat_[64], wave_[64], jolt_[64];  // how hard a tap pushed, 128 times a second, how far that has pushed what lies so many LEDs off, and by how much it changes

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
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t turn(int32_t rate) { return (int32_t)(((uint32_t)clock_ * (uint32_t)rate) >> 16); }  // where something is that goes round so fast
static inline int32_t root(int32_t n) {  // by its leading bits, so a little less where n is large
  if (n < 1024) return roots_[n] >> 5;
  const int32_t up = (23 - __builtin_clz((uint32_t)n)) >> 1;
  return (roots_[n >> (2 * up)] << up) >> 5;
}
static inline int32_t soon(int32_t k) { return (3 * root((k >> 4) * 4096) + 4096 - root((4096 - (k >> 4)) * 4096)) >> 2; }  // a knob that does much of what it does in its first clicks and in its last, 4096 to all
static int32_t reach(int32_t i, int32_t k) {  // where each knob is in the picture, 65536 to all, and K2 to one
  return i == 1 ? k : i == 2 ? (soon(k) + soon(soon(k) << 4)) << 3 : soon(i ? least(65536, most(0, k - 3932) * 512 / 481) : k) << 4;
}
static uint32_t tone(int32_t i) {
  const int32_t j = least(3, i >> 6), f = i * 4 - j * 256;
  uint32_t all = 0;
  for (int32_t z = 0; z < 3; z++) all |= (uint32_t)(INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * f) >> 8)) << (8 * z);
  return all;
}

static inline void pair(int32_t i, int32_t from, int32_t to, int32_t over) {  // one of them and those that lie from here to there
  const int32_t X = px_[i], Y = py_[i] + over;
  int32_t x = ax_[i], y = ay_[i], p = p_[i];
  for (int32_t j = from; j < to; j++) {
    const int32_t dx = X - px_[j], dy = Y - py_[j], u = f_[least(1023, (((dx * dx + dy * dy) >> 8) * ((1 << 26) / ((REACH * REACH) >> 8))) >> 16)], fx = dx * u, fy = dy * u;  // nothing from where they do not feel each other
    x += fx, y += fy, p += u;
    ax_[j] -= fx, ay_[j] -= fy, p_[j] += u;
  }
  ax_[i] = x, ay_[i] = y, p_[i] = p;
}

static void press(Kept& s) {  // how hard they push one another
  constexpr int32_t nx = BW * 256 / REACH, ny = BH * 256 / REACH, cells = nx * ny;
  const auto cell = [&](int32_t i) { return (((s.y[i] >> 4) * ny) >> 15) * nx + (s.x[i] >> 4) * nx / (BW * 256); };
  for (int32_t c = 0; c <= cells; c++) first_[c] = 0;
  for (int32_t i = 0; i < N; i++) first_[cell(i)]++;
  for (int32_t c = 1; c <= cells; c++) first_[c] = (int16_t)(first_[c] + first_[c - 1]);
  for (int32_t i = N - 1; i >= 0; i--) {
    const int32_t q = --first_[cell(i)];
    s.who[q] = (int16_t)i, px_[q] = s.x[i] >> 4, py_[q] = s.y[i] >> 4, ax_[q] = ay_[q] = p_[q] = 0;
  }
  for (int32_t cy = 0, c = 0; cy < ny; cy++) for (int32_t cx = 0; cx < nx; cx++, c++) {
    const int32_t below = cy < ny - 1 ? c + nx : cx, over = cy < ny - 1 ? 0 : -BH * 256, left = cx ? 1 : 0, right = cx < nx - 1 ? 1 : 0;
    for (int32_t i = first_[c]; i < first_[c + 1]; i++) pair(i, i + 1, first_[c + 1 + right], 0), pair(i, first_[below - left], first_[below + right + 1], over);
  }
}

static inline int32_t sway(int32_t i) { return (sine(turn(DRIFT[i][0])) * DRIFT[i][1]) >> 8; }

static void move(int32_t h) {
  Kept& s = *keep_;
  const int32_t k2 = k_[1], stir = k_[0] >> 4, rows = k_[2] >> 4, many = k_[3] >> 4;
  press(s);
  clock_ = (clock_ + h) & 0x7fffffff, up_ += ((tap_ < RISE ? 4096 : 0) - up_) * h / ((tap_ < RISE ? SWELL : FALL) + h), tap_ = least(RISE, tap_ + h);
  const int32_t less = most(0, 65536 - k2) >> 8, pull = less * (128 + less) / 384, draws = pull - pull_, thread = most(0, rows - rows_) * 4096 / (4608 - rows_), twist = ((3 * stir + ((stir * stir) >> 12)) >> 2) - stir_;
  const int32_t hole = (k2 < 65536 ? HOLE[0] + (((HOLE[1] - HOLE[0]) * (k2 >> 4)) >> 12) : HOLE[1] + ((((k2 - 65536) >> 4) * HOLE[2]) >> 12)) * (4096 - ((stir * SHUT) >> 12)) / 4096;
  const int32_t tick = clock_ >> 6, more = tick - tick_, last = beat_[tick_ & 63];
  for (int32_t i = 1; i <= more; i++) beat_[(tick_ + i) & 63] = last + (up_ - last) * i / more;
  int32_t felt = draws | twist;
  const int32_t shove = (SHOVE * (512 - pull)) >> 9;  // half of it where they are drawn in
  for (int32_t i = 0; i < 64; i++) {  // how far a tap has pushed what lies so many LEDs off. It goes out by an LED 64 times a second
    const int32_t to = (((beat_[(tick - i) & 63] * shove) >> 12) * (64 - i)) >> 6;
    jolt_[i] = to - wave_[i], wave_[i] = to, felt |= jolt_[i];
  }
  // where the blades are, which nothing draws
  int32_t blades[M], count = 0;  // those there are
  for (int32_t e = 0; e < M; e++) {
    int32_t* const o = at_[e];
    const int32_t z = e & 1, i = e - BIG, all = i < 0 ? 4096 - many : clip(many * 3 - i * 1024, 0, 4096);
    const int32_t th = turn(DRIFT[4 + z][0]) + e * 9000 + ((sine(turn(DRIFT[6 + z][0])) * DRIFT[6 + z][1]) >> 14);
    if (i < 0) o[0] = BW * 32 + sway(2 + e), o[1] = (e ? BH * 16 : BH * 48) + sway(0) + (e ? sway(1) : -sway(1)), o[4] = (sine(turn(FLEX[e]) + e * 11000) * BEND) >> 14;
    else o[0] = SEAT[i][0] + ((sine(turn(90000 + i * 7000) + i * 20000) * SWAY) >> 8), o[1] = SEAT[i][1] + (SEAT[i][0] == 2240 ? turn(PASS) >> 3 : -(turn(PASS) >> 3));
    o[2] = sine(th + 16384), o[3] = sine(th);
    const int32_t to = -SOFT + (((SOFT + (i < 0 ? hole : (hole * SLIM) >> 12)) * all) >> 12);
    half_[e] = i < 0 ? (LONG[e] * all) >> 12 : SHORT, grow_[e] = whole_[e] || all ? to - thick_[e] : 0, thick_[e] = to, whole_[e] = all, felt |= grow_[e];
    draw_[e] = (PULL * ((pull * all) >> 12)) >> 8, spin_[e] = ((stir * WHIRL) >> 4) / ROUND[i < 0 ? 0 : 1] * (z * 2 - 1);
    if (all) blades[count++] = e;
  }
  const int32_t sum = k2 + k_[0] + k_[2] + k_[3];
  fast_ = sum != sum_ || tap_ < RISE ? FAST[1] : most(FAST[0], fast_ - h * 8), sum_ = sum, pull_ = pull, rows_ = rows, stir_ += twist, tick_ = tick, since_ += h;
  const bool keep = since_ >= EVERY;
  if (keep) since_ -= EVERY, now_ = (now_ + 1) & (KEPT - 1);
  for (int32_t q = 0; q < N; q++) {
    const int32_t i = s.who[q], X = px_[q], Y = py_[q];
    int32_t fx = ax_[q] >> 6, fy = ay_[q] >> 6, u = p_[q] * 5, jx = 0, jy = 0;
    for (int32_t w = 0; w < count; w++) {
      const int32_t e = blades[w], half = half_[e], z = e < BIG ? 0 : 1, edge = thick_[e] + wave_[0] + SOFT, to = felt || pull ? FAR[z] : stir ? most(edge, ROUND[z]) : edge;
      const int32_t* const o = at_[e];
      const int32_t wy = (((Y >> 2) - o[1] + BH * 32) & (BH * 64 - 1)) - BH * 32, wx = (X >> 2) - o[0];
      if (mag(wy) >= half + to || mag(wx) >= half + to) continue;
      const int32_t a = (wx * o[2] + wy * o[3]) >> 14, on = least(mag(a), (half * 3) >> 1), b = ((wy * o[2] - wx * o[3]) >> 14) - ((((on * on) >> 10) * o[4]) >> 12), v = a - clip(a, -half, half);  // along it, across from where it bends to, and beyond its end
      if (mag(b) >= to || mag(v) >= to) continue;
      const int32_t r = most(1, root(v * v + b * b)), d = least(1071, edge - r - ((on * TAPER) >> 10)), left = most(0, FAR[z] - r);
      const int32_t by = 65536 / r, nx = (((v * o[2] - b * o[3]) >> 14) * by) >> 6, ny = (((v * o[3] + b * o[2]) >> 14) * by) >> 6;  // which way that is, 1024 to one
      int32_t out = 0, round = 0;
      if (d > 0) {
        const int32_t n = (d * d * 514) >> 16;
        out = (n * PUSH) >> 8, u += (n * BLUNT) >> 8;
      }
      if (pull) out -= (((least(r, 896) * left) >> (12 - z)) * draw_[e]) >> 8;
      if (stir) round = (most(0, ROUND[z] - r) * spin_[e]) >> 8;
      fx += (nx * out - ny * round) >> 10, fy += (ny * out + nx * round) >> 10;
      if (felt) {  // what the hand does is felt at once, and less the farther off
        const int32_t off = most(0, r - most(0, thick_[e])), far = ((grow_[e] * GROW / (1536 + off) + ((jolt_[least(63, off >> 6)] * whole_[e]) >> 12) - ((draws * DRAWS * least(r, 1536)) >> 12)) * left) >> (12 - z);
        const int32_t about = ((most(0, ROUND[z] - r) * ((((twist * whole_[e]) >> 12) * TWIST) >> 12)) >> 11) * (e & 1 ? 1 : -1);
        jx += (nx * far - ny * about) >> 4, jy += (ny * far + nx * about) >> 4;
      }
    }
    if (X < 256) fx += ((256 - X) * WALL) >> 6;
    else if (X > (BW - 1) * 256) fx += (((BW - 1) * 256 - X) * WALL) >> 6;
    if (rows) {  // the nearest wire, and all the way there while K3 goes up
      const int32_t wire = (((Y * WIRES) >> 15) * 2 + 1) * BH * 128 / WIRES - Y;
      fy = ((fy * (4096 - ((rows * GIVE) >> 12))) >> 12) + ((wire * TAUT * rows) >> 12), jy = ((jy * (4096 - rows)) >> 12) + ((wire * thread) >> 8);
    }
    jx = clip(jx, -65536, 65536), jy = clip(jy, -65536, 65536);
    const int32_t kx = s.vx[i] + ((fx * h + 32) >> 6) + ((jx * THROW) >> 8), ky = s.vy[i] + ((fy * h + 32) >> 6) + ((jy * THROW) >> 8);
    const int32_t vx = clip(kx - ((((kx * h) >> 6) * EASE + 2048) >> 12), -fast_, fast_), vy = clip(ky - ((((ky * h) >> 6) * EASE + 2048) >> 12), -fast_, fast_);
    const int32_t x = clip(s.x[i] + ((jx * MOVE) >> 8) + ((vx * h + 128) >> 8), 0, BW * 4096 - 1), y = (s.y[i] + ((jy * MOVE) >> 8) + ((vy * h + 128) >> 8)) & (BH * 4096 - 1);
    s.vx[i] = vx, s.vy[i] = vy, s.x[i] = x, s.y[i] = y;
    s.l[i] += ((u - s.l[i]) * h * WARM) >> 12;
    if (keep) s.hx[i * KEPT + now_] = (int16_t)(clip(x - ((vx * since_) >> 8), 0, BW * 4096 - 1) >> 6), s.hy[i * KEPT + now_] = (int16_t)(((y - ((vy * since_) >> 8)) & (BH * 4096 - 1)) >> 6);
  }
}

void setup() {
  if (!keep_) keep_ = (Kept*)PFMem::alloc(sizeof(Kept));
  if (!keep_) return;
  Kept& s = *keep_;
  seed_ = esp_random();
  on_ = part_ = left_ = up_ = since_ = now_ = pull_ = rows_ = stir_ = sum_ = fast_ = 0, tap_ = RISE;
  k_[0] = k_[2] = k_[3] = 0, k_[1] = 131072;
  for (int32_t i = 0; i < 1024; i++) {
    roots_[i] = 0;
    for (int32_t b = 512; b; b >>= 1) if ((roots_[i] + b) * (roots_[i] + b) <= i * 1024) roots_[i] = (int16_t)(roots_[i] + b);
  }
  for (int32_t i = 0; i < 1023; i++) {  // how hard two push each other, by the square of how far apart they are
    const int32_t r = most(737, root((2 * i + 1) * 8192)), u = most(0, 4096 - r);
    f_[i] = (int16_t)(((HARD * ((u * u) >> 12)) >> 12) * 539 / r);
  }
  f_[1023] = 0;
  for (int32_t i = 0; i < 256; i++) s.ink[i] = tone(i), kern_[i] = (int16_t)least(256, root(1024 * most(0, 64 - mag(i - 128))));  // how a stroke falls off to the side, 64 to an LED
  for (int32_t i = 0; i < N; i++) {  // evenly, and none quite where it should be
    s.x[i] = (((i * 49472 + deal(3000)) & 65535) * BW) >> 4, s.y[i] = (((i * 37345 + deal(3000)) & 65535) * BH) >> 4;
    s.vx[i] = s.vy[i] = s.l[i] = 0;
    for (int32_t z = i * KEPT; z < (i + 1) * KEPT; z++) s.hx[z] = (int16_t)(s.x[i] >> 6), s.hy[z] = (int16_t)(s.y[i] >> 6);
  }
  memset(at_, 0, sizeof(at_)), memset(thick_, 0, sizeof(thick_)), memset(whole_, 0, sizeof(whole_));
  for (int32_t i = 0; i < 64; i++) beat_[i] = wave_[i] = 0;
  clock_ = deal(32768) * 65536, tick_ = clock_ >> 6;
  for (int32_t i = 0; i < 90; i++) move(STEP);  // they have found their places before anyone looks
}

void update(float dt, const InputFrame& input) {
  if (!keep_) return;
  float* const knob[4] = {&whirlK, &pushK, &wiresK, &bladesK};
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = reach(i, PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f)), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  on_ = 1;
  if (input.btnPressed[1]) tap_ = 0;
  left_ += us * 64;
  int32_t n = left_ / 15625;  // 4096 to a second
  left_ -= n * 15625;
  for (int32_t i = (n + STEP - 1) / STEP; i > 0; i--) {
    const int32_t h = n / i;
    n -= h, move(h);
  }
}

static inline void light(uint8_t* o, int32_t v) { *o = (uint8_t)(v > *o ? v : *o); }
static inline void spot(int32_t X, int32_t Y, int32_t v) {  // where a stroke starts, turns and ends
  const int32_t c = X >> 6, j = Y >> 6, e = kern_[c * 64 - X + 128], g = kern_[c * 64 + 64 - X + 128];
  for (int32_t m = 0; m < 2; m++) {
    const int32_t u = (v * kern_[(j + m) * 64 - Y + 128]) >> 8;
    uint8_t* const o = b_ + ((j + m) & (H - 1)) * ACROSS + c + 4;
    light(o, (u * e) >> 8), light(o + 1, (u * g) >> 8);
  }
}
static inline void level(int32_t from, int32_t to, int32_t Y, int32_t by, int32_t X, int32_t v) {  // every column it crosses
  for (int32_t c = (from + 63) >> 6; c * 64 < to; c++) {
    const int32_t m = Y + (((c * 64 - X) * by) >> 10), j = m >> 6;
    for (int32_t n = 0; n < 2; n++) light(b_ + ((j + n) & (H - 1)) * ACROSS + c + 4, (v * kern_[(j + n) * 64 - m + 128]) >> 8);
  }
}

static void strokes(const Kept& s) {  // each with the way it has come
  const int32_t rows = k_[2] >> 4;
  const int32_t open = ((OPEN[0] + ((OPEN[1] * stir_) >> 12)) * (4096 - rows)) >> 12, even = (DASH[0] * root(rows * 4096) + DASH[1] * ((rows * rows) >> 12)) >> 12;  // how long a stroke is and how long a dash
  for (int32_t i = 0; i < N; i++) {  // the harder it is pressed the brighter
    const int32_t u = clip(s.l[i] >> 4, 0, 2048), v = least(255, ((CALM * least(1024, s.l[i])) >> 10) + u * u * 150 / (u * u + 5000) + u / 7);
    if (v <= 0) continue;
    int32_t X = s.x[i] >> 6, Y = s.y[i] >> 6, left = open, len = since_;
    spot(X, Y, v);
    if (rows) for (int32_t off = mag(((Y * WIRES / (H * 64)) * 2 + 1) * H * 32 / WIRES - Y), dash = (even * ((i & 7) + 4) * most(0, 205 - ((off * 5) >> 2))) >> 11, c = most(-4, (X - dash + 63) >> 6), end = least(BW + 4, (X + dash + 63) >> 6), j = Y >> 6, by = 65536 / most(1, dash * dash); c < end; c++) {  // which fades toward both ends
      const int32_t m = c * 64 - X, u = v - ((((m * m * by) >> 8) * v) >> 8);
      for (int32_t n = 0; n < 2; n++) light(b_ + ((j + n) & (H - 1)) * ACROSS + c + 4, (u * kern_[(j + n) * 64 - Y + 128]) >> 8);
    }
    for (int32_t z = 0; left > 0; z++) {  // back along the way it came
      const int32_t q = i * KEPT + ((now_ - z) & (KEPT - 1));
      int32_t dx = s.hx[q] - X, dy = ((s.hy[q] - Y + H * 32) & (H * 64 - 1)) - H * 32;
      if (len > left) dx = dx * left / len, dy = dy * left / len;
      left -= len, len = EVERY;
      if (mag(dx) > mag(dy)) level(least(X, X + dx), most(X, X + dx), Y, dy * 1024 / dx, X, v);
      else if (dy) {
        const int32_t to = most(Y, Y + dy), by = dx * 1024 / dy;
        for (int32_t j = (least(Y, Y + dy) + 63) >> 6; j * 64 < to; j++) {  // or every row
          const int32_t m = X + (((j * 64 - Y) * by) >> 10), c = m >> 6;
          uint8_t* const o = b_ + (j & (H - 1)) * ACROSS + c + 4;
          light(o, (v * kern_[c * 64 - m + 128]) >> 8), light(o + 1, (v * kern_[c * 64 + 64 - m + 128]) >> 8);
        }
      }
      X += dx, Y += dy;
      spot(X, Y, v);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (keep_) {
    memset(b_, 0, sizeof(b_));
    strokes(*keep_);
    for (int32_t r = 0; r < H; r++) {
      const uint8_t* const o = b_ + r * ACROSS + 4 + RIM;
      for (int32_t c = 0; c < W; c++) {
        const uint32_t v = keep_->ink[o[c]];
        PFCanvas::setPixel(c, r, (uint8_t)v, (uint8_t)(v >> 8), (uint8_t)(v >> 16));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace AddedMass
