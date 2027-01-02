// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Terminal Velocity
// Author:  patternflow-lab
// Lineage: original, pattern round 827, sheet 829. A shaft of slabs, each
//          turned on from the one above it, and a light that falls past them
//          as fast as the air lets it. From memory
// Twin:    incoming/pattern-study/patterns/terminal-velocity.js (the JavaScript is the source of truth)
//
// The device's copy of Terminal Velocity, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. update() works out about thirty slabs, more with K4 halfway, with a few 64-bit products each.
// draw() asks a square of 32 by 32 LEDs which of them reach into it and cuts it
// in four until the answer is simple, so flat planes cost next to nothing and
// the time goes into edges. A slab takes nine products to ask and up to four for
// each LED it is laid over. There are no floats in the drawing. 18 KB of statics,
// no PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TerminalVelocity {
const char* NAME = "Terminal Velocity";
const char* const KNOB_LABELS[4] = {"Wall", "Turn", "Round", "Split"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}; constexpr float SPAN[4] = {32768.0f, 16384.0f, 65536.0f, 69719.0f};
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves.
constexpr int32_t GLIDE = 136;
// A thing one deep and one across is so many LEDs wide. Nothing nearer than this is drawn, 65536 to one deep. And how far off the panel a line may lie, 16384 to an LED.
constexpr int32_t LENS = 70, NEAR = 3277, EDGE = 4915200;
// One place in three has a slab, and on K4 it comes apart into three that open like a fan until each is in its own place. From one slab to the next, 65536 to one deep, and from one place to the next. How many places go by in a second, 1024 to one. How many are kept behind the eye, and in all.
constexpr int32_t SPLIT = 3, STEP = 28180, GAP = 9393, DOWN = 2460, BACK = 15, SLABS = 110;
// How deep the slabs go, 4096 to one, how much less deep with K4 all the way up, and how deep they come apart.
constexpr int32_t DEEP[3] = {53248, 26624, 12288};
// How far round each place is from the one before, 2^32 to a round, and the same 65536 to a round: 32 degrees. How many slabs on, one stands on the same side again, 16384 to one, with K2 down, what the middle adds, and what the top takes back. How far off the light they face, and how crooked they stand, 65536 to a round.
constexpr uint32_t ROUND = 381774871u;
constexpr int32_t NEXT = 5825, SIDES[3] = {24576, 40960, 16384}, FACE = 10000, LOOSE = 3651;
// How far from the middle a slab ends, 4096 to one, and how much farther some do. How far the eye sways. How much of its edge K3 bends round the middle, 16384 to all of it, and how far in that pulls it. And how much faster K3 and K4 go at either end than halfway.
constexpr int32_t REACH[2] = {2540, 1393}, ASIDE[2] = {655, 901}, ARC = 11141, PULL = 3277, LEAN = 5215;
// Where the bottom lies, 16 to an LED, and how far that wanders.
constexpr int32_t LOOK[4] = {504, 1016, 128, 320};
// How thick a slab is with K1 down, 65536 to one. How light the top sides are, and how much lighter some. And how light a wall is right at the eye, and how much lighter two deep, 256 to one.
constexpr int32_t WALL = 1311, TOP[2] = {84, 150}, CLOSE[2] = {76, 184};
// A light starts just behind the eye at a speed, and the air holds it to another, 2^20 to one deep and by the 1024th of a second. How deep it is seen, how many there may be, and how long until the next.
constexpr int32_t DROP[2][2] = {{-1258291, 2560}, {393216, 2560}}, AIR = 6144, LAST = 10485760, LAMPS = 12, AGAIN = 614, KINDLE = 82, WAIT[2] = {3072, 2560};
// A wall by day, from turned away to turned to the light, and with a light going by. The dark ones have as much red as green, or the few steps the panel has down there turn the navy purple and back.
constexpr int32_t INK[5][3] = {{1, 1, 7}, {40, 40, 70}, {112, 120, 156}, {204, 206, 218}, {255, 250, 234}}, HOT[5][3] = {{60, 8, 10}, {150, 24, 16}, {236, 76, 26}, {255, 160, 64}, {255, 240, 200}};
// How fast the eye sways and the daylight goes round, 2^32 to a round in a 1024th of a second.
constexpr uint32_t SWAY[5] = {157000, 116000, 212000, 143000, 50000};
// The slabs in a square times its size may be so many for it to be laid at once.
constexpr int32_t BRUSH = 12;

float wallK = 0.0f, turnK = 2.0f, roundK = 0.0f, splitK = 0.06f;  // where the Lab opens them

struct Lamp { int32_t z, v, on; };
struct Ink { uint32_t rb, g; };  // red and blue in one number, 16 bits apart, so that they are mixed together
struct Edge { int32_t d, w, a; };  // how far from the middle a slab ends, 16384 to an LED, one over how deep that is, 65536 to one, and how much it bends round
struct Slab { int32_t nx, ny, wide, a0, a1, d0, d1, w0, w1, slope, soft; Ink c, up; int32_t most, least, all, top; };  // which way it lies, its top edge and its bottom edge, the colours of its wall and its top, and what square() finds

static int32_t k_[4], to_[4], left_[4], on_, part_, at_, next_, since_, want_, lamps_, slabs_, mx_, my_;
static uint32_t seed_, n_, sway_[5];
static int32_t two_[257];
static Lamp lamp_[LAMPS];
static Slab slab_[SLABS];
static Slab *all_[SLABS], *near_[5][SLABS];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(uint32_t n) {  // chance, 0 to 65535, the same for the same n
  uint32_t h = (seed_ ^ (n * 2654435761u)) * 1274126177u;
  h ^= h >> 15, h *= 2246822519u, h ^= h >> 13;
  return (int32_t)((h >> 8) & 65535u);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t cosine(int32_t t) { return sine(t + 16384); }
static inline int32_t lean(int32_t k) { return k + ((sine(k) * LEAN) >> 14); }
static int32_t two(int32_t x) {  // 2 to the x 65536ths, 16384 to one
  const int32_t i = x >> 16, f = (x >> 8) & 255, m = two_[f] + (((two_[f + 1] - two_[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  on_ = part_ = want_ = lamps_ = slabs_ = mx_ = my_ = 0, n_ = 0, at_ = 20000, next_ = 300, since_ = 1024;
  for (int32_t i = 0, e = 16777216; i <= 256; i++) two_[i] = e >> 9, e = (int32_t)(((int64_t)e * 16822703) >> 24);  // 2 to the i 256ths
  for (int32_t i = 0; i < 5; i++) sway_[i] = (uint32_t)deal((uint32_t)(2 + i)) << 16;
}

static int32_t shade(const int32_t (*list)[3], int32_t v, int32_t i) {  // along the list, 0 to 255
  const int32_t j = v >> 6;
  return list[j][i] + (((list[j + 1][i] - list[j][i]) * (v & 63)) >> 6);
}
static Ink paint(int32_t cold, int32_t warm, int32_t hot) {
  uint32_t c[3];
  for (int32_t i = 0; i < 3; i++) {
    const int32_t a = shade(INK, least(255, cold), i);
    c[i] = (uint32_t)(a + (((shade(HOT, least(255, warm), i) - a) * hot) >> 8));
  }
  return {(c[0] << 16) | c[2], c[1]};
}
static int32_t own(uint32_t m, uint32_t n, uint32_t i, int32_t open) { return (deal(m * 2 + i) * (4096 - open) + deal(n * 2 + i) * open) >> 12; }  // chance, from that of the first of the three to its own
static Edge edge(int32_t q, int32_t out, int32_t r, int32_t arc) {
  const int32_t i = (int32_t)(4294967296LL / q);
  return {(int32_t)(((int64_t)out * i * LENS) >> 14), i, (int32_t)(((int64_t)arc * q) >> 15) * 16 / ((LENS * r) >> 6)};
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&wallK, &turnK, &roundK, &splitK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 65536.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 65536.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 65536);
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (to == k_[i]) continue;
    k_[i] += !on_ || t >= left_[i] ? to - k_[i] : (to - k_[i]) * t / left_[i], left_[i] -= t;
  }
  on_ = 1;
  const int32_t k1 = k_[0], k2 = k_[1], k3 = lean(k_[2]), k4 = lean(k_[3]);
  at_ += (DOWN * t) >> 4;  // 65536 to a place
  while (at_ >= 65536) at_ -= 65536, n_++;
  for (int32_t i = 0; i < 5; i++) sway_[i] += SWAY[i] * (uint32_t)t;
  next_ -= t, since_ = least(1024, since_ + t);
  if (input.btnPressed[0]) want_ = 1;
  const bool tapped = want_ && since_ >= AGAIN;  // a tap too soon after the last one waits its turn
  int32_t kept = 0;
  for (int32_t i = 0; i < lamps_; i++) {
    Lamp q = lamp_[i];
    q.on = least(256, q.on + 256 * t / KINDLE), q.v += ((AIR - q.v) * t) >> 9, q.z += q.v * t;
    if (q.z < LAST) lamp_[kept++] = q;
  }
  lamps_ = kept;
  if (tapped || next_ <= 0) {
    if (lamps_ == LAMPS) for (int32_t i = 1; i < LAMPS; i++) lamp_[i - 1] = lamp_[i];
    else lamps_++;
    lamp_[lamps_ - 1] = {DROP[tapped][0], DROP[tapped][1], tapped ? 77 : 256};  // a hand throws it
    if (tapped) since_ = want_ = 0;
    next_ = next_ > 0 ? most(next_, AGAIN) : WAIT[0] + ((deal(n_ ^ 1431655765u) * WAIT[1]) >> 16);
  }

  const int32_t apart = k2 + ((most(0, 32768 - k2) * 3) >> 4);  // K2 all the way down still leaves them a little apart. Edges that lie quite side by side would all cross the empty half at once when K3 bends them
  const int32_t sides = k2 < 32768 ? SIDES[0] + ((k2 * SIDES[1]) >> 15) : SIDES[0] + SIDES[1] - (((k2 - 32768) * SIDES[2]) >> 15);  // how many slabs on, one stands on the same side again
  const int32_t w = k1 < 32768 ? (((k1 >> 1) * ((k1 + 65536) >> 1) >> 14) * 2) / 3 : k1 - (((k1 - 32768) * 7) >> 4);  // a wall far down looks no longer for being thicker, so it grows faster and faster up to the middle. After that there is less and less left to fill
  const int32_t gone = (GAP * (at_ >> 2)) >> 14, thick = WALL + (((((STEP * sides) >> 14) * (w >> 2)) >> 14) * two(-((k4 * 5) >> 2)) >> 14);
  const int32_t deep = DEEP[0] - ((DEEP[1] * (k4 >> 2)) >> 14), arc = (ARC * (k3 >> 2)) >> 14, turn = (int32_t)(sway_[4] >> 16);
  const int32_t ca = (ASIDE[0] * sine((int32_t)(sway_[0] >> 16))) >> 14, cb = (ASIDE[1] * sine((int32_t)(sway_[1] >> 16))) >> 14, lx = cosine(turn), ly = sine(turn);
  mx_ = LOOK[0] + ((LOOK[2] * sine((int32_t)(sway_[2] >> 16))) >> 14), my_ = LOOK[1] + ((LOOK[3] * sine((int32_t)(sway_[3] >> 16))) >> 14);  // 16 to an LED
  const int32_t sun = most(0, k1 - 32768) >> 1;  // past the middle K1 lights the top sides too, the deep ones first and one after the other, so that none of them stays long in the dark steps of the panel
  slabs_ = 0;
  for (int32_t j = 0; j < SLABS; j++) {
    const uint32_t n = n_ + (uint32_t)j, l = n % (uint32_t)SPLIT, m = n - l;
    const int32_t first = (j - (int32_t)l - BACK + 1) * GAP - gone, open = l ? least(k4 >> 4, DEEP[2] - (first >> 4)) : 0;  // which of the three it is, where the first of them is, and how far it has come away from that, 4096 to all the way
    const int32_t z = first + (((int32_t)l * GAP * open) >> 12), under = z + thick, left = deep - (z >> 4);
    if (under < NEAR * 2 || left <= 0 || (l && open <= 0)) continue;
    const int32_t crook = own(m, n, 0, open), a = turn + FACE + (((apart >> 1) * (((int32_t)(m * ROUND) >> 16) + (((int32_t)l * NEXT * open) >> 12))) >> 14) + (((crook - 32768) * LOOSE) >> 16);
    const int32_t nx = cosine(a), ny = sine(a), r = ((REACH[0] + ((REACH[1] * own(m, n, 1, open)) >> 16)) * (16384 - ((PULL * (k3 >> 2)) >> 14))) >> 14, out = r - ((nx * ca + ny * cb) >> 14);
    const Edge e0 = edge(most(z, NEAR), out, r, arc), e1 = edge(under, out, r, arc);
    const int32_t d1 = least(e1.d, e0.d - 16384), w1 = e0.w - (int32_t)(((int64_t)(e0.w - e1.w) * (65536 - k3)) >> 16);  // no wall is thinner than an LED
    const int64_t steep = (int64_t)(e0.w - w1) * 16384 / (e0.d - d1);
    const int32_t lit = (((nx * lx + ny * ly) >> 14) + 16384) >> 7, zm = (most(0, z) >> 4) + least(2048, (thick * 26) >> 10);  // 256 to turned to the light. 4096 to one deep
    const int32_t bare = clip((sun - clip(20480 - zm, 0, 12288)) * 4, 0, 16384);
    int32_t hot = 0, above = 0;
    for (int32_t i = 0; i < lamps_; i++) {  // it shines farther back than ahead
      const Lamp& q = lamp_[i];
      const int32_t b = (zm - (q.z >> 8)) >> 2, x = (b * b) >> 8, g = most(0, 4096 - (b < 0 ? x >> 2 : (x * 3) >> 2)), on = (q.on * least(256, (LAST - q.z) >> 14)) >> 8;
      hot += (((g * g) >> 12) * on) >> 8;
      if (b > 0) {  // the top sides from above and from farther off, and not at all from below
        const int32_t f = most(0, 4096 - (x >> 2));
        above += (((((f * f) >> 12) * on) >> 8) * least(512, b)) >> 9;
      }
    }
    hot = least(256, hot >> 4), above = least(256, above >> 4);
    const int32_t close = CLOSE[0] + ((least(8192, zm) * CLOSE[1]) >> 13), dim = (two(-zm * 3) * least(256, left >> 5)) >> 8, faint = (dim * close) >> 8, flat = TOP[0] + ((TOP[1] * deal(n * 2 + 77)) >> 16);  // 16384 to one
    Slab& s = slab_[slabs_++];
    s.nx = (nx * (16384 - arc)) >> 14, s.ny = (ny * (16384 - arc)) >> 14, s.wide = mag(s.nx) + mag(s.ny), s.a0 = e0.a, s.a1 = e1.a;
    s.d0 = z < NEAR ? 1000000000 : clip(e0.d, -EDGE, EDGE), s.d1 = clip(d1, -EDGE, EDGE), s.w0 = e0.w, s.slope = steep > 4000 ? 4000 : (int32_t)steep, s.w1 = w1 + s.slope, s.soft = 4194304 / (s.slope + (s.slope >> 2) + 1);  // the first LED of a wall is as near as its top, so that a step is never thinner than that
    s.c = paint(((62 + ((194 * lit) >> 8)) * faint) >> 14, ((41 + ((214 * lit) >> 8)) * (close + 256)) >> 9, hot);
    s.up = bare ? paint((((flat * ((faint + dim) >> 1)) >> 14) * bare) >> 14, 40 + (((50 + flat) * bare) >> 14), (above * bare) >> 14) : Ink{0, 0};
  }
}

static inline Ink mix(Ink a, Ink b, int32_t much) {  // 256 to all of b
  const uint32_t t = (uint32_t)much, k = 256u - t;
  return {((a.rb * k + b.rb * t) >> 8) & 0xff00ffu, (a.g * k + b.g * t) >> 8};
}
static inline void put(int32_t x, int32_t y, Ink c) { PFCanvas::setPixel(x, y, (uint8_t)(c.rb >> 16), (uint8_t)c.g, (uint8_t)c.rb); }
struct Cut { const Slab* e; int32_t v, w, wall, top; };
static Cut line_[SLABS];
// Most of the picture is flat, so a whole square of LEDs is looked at first. What does not reach into it, or is hidden all over it, is left out. If one wall or one top side is all there is, the square is filled in one go. If each slab in it is clearly in front of the next, they are laid over one another, and how much of an LED one takes up is how far that is from its edge. If not, the square is cut in four, and in the smallest ones every LED has an order of its own.
static void square(int32_t x0, int32_t y0, int32_t level, Slab* const* from, int32_t count) {
  const int32_t size = 32 >> level, half = size * 8, cx = x0 * 16 + half - mx_, cy = y0 * 16 + half - my_;
  const int32_t ax = mag(cx), ay = mag(cy), ix = most(0, ax - half), iy = most(0, ay - half), ox = ax + half, oy = ay + half, in2 = (ix * ix + iy * iy) >> 4, out2 = (ox * ox + oy * oy) >> 4;  // how near the middle it comes, and how far from it
  Slab** const near = near_[level];
  int32_t cover = 0, found = 0, many = 0;
  for (int32_t i = 0; i < count; i++) {
    Slab& e = *from[i];
    if (e.w0 <= cover) break;
    const int32_t u = e.nx * cx + e.ny * cy, o = e.wide * half, lo = (u - o) >> 4, hi = (u + o) >> 4, g = hi + ((e.a1 * out2) >> 3) - e.d1, f = lo + ((e.a1 * in2) >> 3) - e.d1;
    near[found] = &e, found += g > 0;
    if (lo + ((e.a0 * in2) >> 3) >= e.d0) { cover = e.w0, e.all = 2, e.top = 1, e.most = e.least = e.w0; break; }
    const int32_t top = hi + ((e.a0 * out2) >> 3) >= e.d0, in = f > 0, near1 = least(e.w0, e.w1 + ((clip(g >> 4, 0, 262143) * e.slope) >> 10)), far1 = least(e.w0, e.w1 + ((clip(f >> 4, 0, 262143) * e.slope) >> 10));
    e.top = top, e.most = top ? e.w0 : near1, e.least = in ? far1 : e.w1, e.all = in & (top ^ 1), cover = most(cover, in ? far1 : 0);
  }
  for (int32_t i = 0; i < found; i++) near[many] = near[i], many += near[i]->most >= cover;
  int32_t back = 0, mixed = 0;
  for (int32_t i = many - 1; i >= 0; i--) mixed |= near[i]->least < back, back = most(back, near[i]->most);
  const int32_t full = many ? near[many - 1]->all : 0, over = many - (full > 0);
  const Ink base = !full ? Ink{0, 0} : full == 2 ? near[many - 1]->up : near[many - 1]->c;  // what is behind them all
  if (!mixed && !over) {
    if (!base.rb && !base.g) return;  // it is dark already
    for (int32_t y = y0; y < y0 + size; y++) for (int32_t x = x0; x < x0 + size; x++) put(x, y, base);
    return;
  }
  if (!mixed && (size * over <= BRUSH || size == 2)) {
    for (int32_t y = y0; y < y0 + size; y++) for (int32_t x = x0; x < x0 + size; x++) {
      const int32_t px = x * 16 + 8 - mx_, py = y * 16 + 8 - my_, far = (px * px + py * py) >> 4;
      Ink c = base;
      for (int32_t i = over - 1; i >= 0; i--) {
        const Slab& e = *near[i];
        const int32_t u = (e.nx * px + e.ny * py) >> 4;
        c = mix(c, e.c, clip(((u + ((e.a1 * far) >> 3) - e.d1) >> 6) + 128, 0, 256));
        if (e.top) c = mix(c, e.up, clip(((u + ((e.a0 * far) >> 3) - e.d0) >> 6) + 128, 0, 256));
      }
      put(x, y, c);
    }
    return;
  }
  if (mixed && (size == 2 || (size == 4 && many == 2))) {
    for (int32_t y = y0; y < y0 + size; y++) for (int32_t x = x0; x < x0 + size; x++) {
      const int32_t px = x * 16 + 8 - mx_, py = y * 16 + 8 - my_, far = (px * px + py * py) >> 4;
      int32_t n = 0;
      for (int32_t i = many - 1; i >= 0; i--) {  // the nearer it is the later it comes
        const Slab& e = *near[i];
        const int32_t u = (e.nx * px + e.ny * py) >> 4, in = u + ((e.a1 * far) >> 3) - e.d1, wall = clip((in >> 6) + 128, 0, 256), top = e.top ? clip(((u + ((e.a0 * far) >> 3) - e.d0) >> 6) + 128, 0, 256) : 0;
        if (!wall) continue;
        const int32_t v = top >= 128 ? e.w0 + e.slope * 2 : e.w1 + ((least(262143, in >> 4) * e.slope) >> 10), w = least(e.w0, v);
        int32_t j = n++;
        for (; j && line_[j - 1].w > w; j--) line_[j] = line_[j - 1];
        line_[j] = {&e, v, w, wall, top};
      }
      Ink c = {0, 0};
      for (int32_t i = 0; i < n; i++) {  // where two go through each other they share the LED
        const Cut& q = line_[i];
        int32_t t = q.wall;
        if (i && line_[i - 1].wall == 256) {
          const Slab& p = line_[i - 1].e->soft < q.e->soft ? *line_[i - 1].e : *q.e;
          t = (t * least(256, ((least(q.v - line_[i - 1].w, p.slope * 2) * p.soft) >> 14) + 128)) >> 8;
        }
        c = mix(c, mix(q.e->c, q.e->up, q.top), t);
      }
      put(x, y, c);
    }
    return;
  }
  const int32_t h = size >> 1;
  for (int32_t i = 0; i < 4; i++) square(x0 + (i & 1) * h, y0 + (i >> 1) * h, level + 1, near, many);
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H), PFCanvas::clear();
  for (int32_t i = 0; i < slabs_; i++) all_[i] = &slab_[i];
  for (int32_t y = 0; y < H; y += 32) for (int32_t x = 0; x < W; x += 32) square(x, y, 0, all_, slabs_);
  PFCanvas::present();
}
}  // namespace TerminalVelocity
