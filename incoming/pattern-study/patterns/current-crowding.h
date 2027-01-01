// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Current Crowding
// Author:  patternflow-lab
// Lineage: original, pattern round 814, sheet 816. Light that runs through a
//          plate and has to go round the ends of the cuts in it. From memory
// Twin:    incoming/pattern-study/patterns/current-crowding.js (the JavaScript is the source of truth)
//
// The device's copy of Current Crowding, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. What a cut does to the light is the root of a complex number and one
// over it. Both come from one table of 226 steps, so nothing is divided at an
// LED. The light is worked out at every eighth LED both ways. At every fourth
// it is what the four round about have between them, except near a cut, where it
// is worked out again. Between those it runs on straight, and so does how
// bright it is. A square near the end of a cut takes one more sum, which tells
// how the light bows in it. A square a cut runs through takes the same light
// turned about on the far side. Only in the few squares on the very end is the
// light worked out at every LED. A square in the open part of a cut is filled
// in one go. All of it is static, 31 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CurrentCrowding {
const char* NAME = "Current Crowding";
const char* const KNOB_LABELS[4] = {"Rank", "Cut", "Threads", "Carry"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 6, CELL = 4, NX = W / CELL + 1, NY = H / CELL, ROWS = 8;  // how many cuts, how far apart the LEDs are at which the light is worked out, and how many rows of those are kept. Between them it runs on straight, except beside a cut
constexpr int32_t LIE = 11786, STRAY = 3760, SWING = 4000, TIDE = 2700;  // which way the cuts lie, 65536 to all round, how far apart two may lie, how far the light swings to either side of straight across them, and how fast, 65536 to there and back in a second
constexpr int32_t BAND = 20, LONG = 1750, SHORT[3] = {112, 96, 432};  // how far a cut runs to each side of where it starts, 16 to an LED: at least, what chance adds and what luck adds, how far down the panel from its own place it may start, LEDs, and how far it runs once it carries all the light it can, 1024 to that
constexpr int32_t SLOW = 80, FAST = 736, MOST = 1760, BRAKE = 100;  // how fast an end runs, 16 to an LED: when no light is held up, what the light adds, and at most, in a second, and how soon it stops, 1024 to a second
constexpr int32_t ZIP = 700, HOLD[2] = {1300, 3000}, WAIT[2] = {100, 2400}, FIRST[6] = {500, 1500, 60, 2300, 1000, 1900};  // how long a cut stays, at least and what chance adds, how long until the next, at least and what bad luck adds, and until each of the first, 1024 to a second, and how fast it zips shut, LEDs in a second, 16 to one
constexpr int32_t DRAWN = 400, SEAM[2] = {376, 154}, RANK[3] = {228, 464, 320};  // the place of each cut end to end: how far from one to the next and how long to each side. And side by side: how far apart, how long and how far every other one is shifted, 16 to an LED, and how much shorter they are halfway there, 1024 to all
constexpr int32_t THIN = 5, EDGE = 154;  // half the width of a hairline, 16 to an LED, and how far past its edge a cut still darkens, 256 to an LED
constexpr int32_t TIP = 64, BENT = 112, REACH = 112;  // how far from the end of a cut every LED is worked out, how far the light bows between four corners, and how far every corner is worked out, 16 to an LED
constexpr int32_t YANK = 150, PULL = 1900, SPRING = 80, REST = 11, GAPE = 130, SHARE = 60;  // how long a tap pulls, 1024 to a second, how hard, how hard it is pulled back and how soon it is at rest, how long a cut takes to gape when more light meets it, and how long the light takes to find its way round, 1024 to a second
constexpr int32_t STEPS = 1408, ONE = 768, PITCH = 54, DENSE = 2248, TRAIL = 92, GONE = 327;  // how many steps of light the tables have, 64 to twice as much, which of them the light in a whole plate is, how close the threads lie, 256 to every other LED, from where on they run together because they are closer than the LEDs, and how far a thread may run ahead of where it was, 1024 to a second ago, before it smears to nothing, 1214 to the next thread
constexpr uint8_t COLOURS[6][3] = {{0, 0, 0}, {20, 0, 90}, {90, 40, 220}, {215, 170, 255}, {255, 245, 250}, {255, 190, 60}};  // what a fifth more of the light each time looks like

float rankK = 0.0f, cutK = 2.0f, threadsK = 0.0f, carryK = 0.06f;  // where the Lab opens them

struct Cut {  // what its dome glows with, the place its light bends round, 16 to an LED, and how close to it that is worked out at all, where it starts, how it lies, how far it may run each way and how far it has, 65536 to all of it, whether it is on its way shut, and how long it stays
  int32_t glow, foc, core, hx, hy, dev, l0, l1, g0, g1, shut, hold, wait, side, zip;
  int32_t x, y, c, q, e0, e1, m, a, b, f, full, met, pn, pt, e, o, ka, kb, ia, ib, pa, pb;  // and in this frame: its place, its ends, its middle, half its length and width, where its light bends round, how much of a cut it is yet, how much light meets it across and along, 1024 to one, and what that does to the plate
};
static Cut cut_[N];
static int32_t vx_[ROWS * N * NX], vy_[ROWS * N * NX], v_[ROWS * N * NX];  // what each cut does to the light at a few rows of the lattice
static int32_t sum_[3][ROWS * NX];  // and all of them together
static int32_t trail_[(NY + 1) * NX], sharp_[ROWS * NX], lag_, blur_;  // where the threads were a moment ago, 16 to one, and how sharp they are, 256 to all
static bool combing_;
static uint8_t near_[NY * (NX - 1)], over_[NY * (NX - 1)], bent_[NY * (NX - 1)], split_[NY * (NX - 1)], deep_[NY * (NX - 1)];  // what the cuts do to each square, a bit for each cut: it ends there or close by, it runs on through, it darkens some of the square or the whole
static int32_t roots_[226], back_[226];
static int16_t dome_[65], light_[STEPS], comb_[STEPS], thread_[512];
static uint8_t red_[1472], green_[1472], blue_[1472];  // from 8 under black to well over the brightest, so that a thread needs no stop at either end
static constexpr int32_t SPARE = 8;
static uint32_t seed_;
static int32_t k_[4], on_, part_, tide_, tap_, way_, off_, push_, jx_, jy_, carry_, lit_, combed_;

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
static int32_t slow(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t root(int32_t n) {  // of anything under 2147483648, by a table and straight on between its steps
  if (n <= 0) return 0;
  const int32_t by = (__builtin_clz((uint32_t)n) - 1) & 30, m = n << by, i = (m >> 23) - 32;
  return (roots_[i] + (((roots_[i + 1] - roots_[i]) * ((m >> 15) & 255)) >> 8)) >> (by >> 1);
}
static int32_t gap(const Cut& l, int32_t x, int32_t y) {  // how far a place is from a cut, near enough, 16 to an LED
  const int32_t dx = x - l.x, dy = y - l.y, u = most(0, mag(((dx * l.c + dy * l.q) >> 14) - l.m) - l.a), v = most(0, mag((dy * l.c - dx * l.q) >> 14) - l.b);
  return most(u, v) + ((least(u, v) * 3) >> 3);
}
static void start(int32_t i) {  // a new cut, as far from the others as chance finds
  Cut& s = cut_[i];
  int32_t best = -1;
  for (int32_t n = 0; n < 8; n++) {
    const int32_t x = 96 + deal(832), y = clip(((2 * i + 1) * H * 8) / N - BAND * 16 + deal(BAND * 32), 96, H * 16 - 96);
    int32_t far = 99999;
    for (int32_t l = 0; l < N; l++) if (l != i && cut_[l].l0) far = least(far, gap(cut_[l], x, y));
    if (far > best) best = far, s.hx = x, s.hy = y;
  }
  const int32_t luck = deal(256), late = deal(256), run = SHORT[0] + ((luck * luck * SHORT[2]) >> 16);
  s.x = s.hx, s.y = s.hy;
  s.dev = deal(STRAY) - (STRAY >> 1), s.l0 = run + deal(SHORT[1]), s.l1 = run + deal(SHORT[1]);
  s.g0 = s.g1 = s.shut = s.zip = 0, s.hold = HOLD[0] + deal(HOLD[1]), s.wait = WAIT[0] + ((late * late * WAIT[1]) >> 16), s.side = deal(2);
  s.pn = s.pt = 300, s.met = 8000;
}
// The flow round a cut of which the light bends round f, at x along it and y across, 16 to an LED: the root of z times z less f, 128 to an LED, less z, and z over that root, less one, 1024 to one.
static inline __attribute__((always_inline)) void bend(int32_t x, int32_t y, int32_t f, int32_t core, int32_t& gr, int32_t& gi, int32_t& sr, int32_t& si) {
  const int32_t ar = x * x - y * y - f, ai = mag(2 * x * y), ma = most(mag(ar), core), z = __builtin_clz((uint32_t)(ma | ai)), p = (int32_t)(((uint32_t)ma << z) >> 17), q = (int32_t)(((uint32_t)ai << z) >> 17);
  const int32_t n = p * p + q * q, h = (n >> 23) - 32, t = (n >> 15) & 255, r0 = roots_[h], b0 = back_[h];
  const int32_t r = ((r0 + (((roots_[h + 1] - r0) * t) >> 8)) << 10) >> (z - 7), back = b0 + (((back_[h + 1] - b0) * t) >> 8);
  const int32_t n2 = (r + ma) << 5, z2 = (__builtin_clz((uint32_t)n2) - 1) >> 1, m = n2 << (z2 * 2), h2 = (m >> 23) - 32, t2 = (m >> 15) & 255, r2 = roots_[h2], b2 = back_[h2];
  const int32_t big = (r2 + (((roots_[h2 + 1] - r2) * t2) >> 8)) >> z2, small = ((ai >> (10 - z2)) * (b2 + (((back_[h2 + 1] - b2) * t2) >> 8))) >> 15;
  const int32_t u = ar < 0 ? small : big, v = ar < 0 ? big : small;
  const int32_t a = x < 0 ? -u : u, b = y < 0 ? -v : v, c = x * 8 - a, d = y * 8 - b, k = 28 - z;
  sr = -c, si = -d;
  gr = (((c * a + d * b) >> k) * back) >> 15, gi = (((d * a - c * b) >> k) * back) >> 15;
}
static int32_t open(int32_t i, int32_t u) {  // how far an end may go on, 256 to at full speed. It stops short of another cut
  const Cut& s = cut_[i];
  const int32_t x = s.x + ((u * s.c) >> 14), y = s.y + ((u * s.q) >> 14);
  int32_t far = 9999;
  for (int32_t l = 0; l < N; l++) if (l != i && cut_[l].e1 - cut_[l].e0 > 24) far = least(far, gap(cut_[l], x, y));
  return clip((far - 40) * 5, 0, 256);
}

void setup() {
  seed_ = esp_random();
  k_[0] = k_[1] = 32768, k_[2] = k_[3] = 0;
  combing_ = false, lag_ = 0, blur_ = 1024, on_ = part_ = tap_ = off_ = push_ = jx_ = jy_ = carry_ = 0, way_ = 1, lit_ = combed_ = -1;
  memset(cut_, 0, sizeof(cut_));
  for (int32_t i = 0; i < 226; i++) roots_[i] = slow((uint32_t)(i + 32) * 8388608u), back_[i] = 1073741824 / roots_[i];  // 65536 to the root of 4294967296
  for (int32_t i = 0; i <= 64; i++) dome_[i] = (int16_t)slow((4096 - i * i) * 16);  // 256 to all
  for (int32_t i = 0; i < 1472; i++) {
    const int32_t at = clip(i - SPARE, 0, 1023) * 5, n = least(4, at >> 10), f = at - n * 1024;
    const uint8_t *p = COLOURS[n], *q = COLOURS[n + 1];
    red_[i] = (uint8_t)(p[0] + (((q[0] - p[0]) * f) >> 10)), green_[i] = (uint8_t)(p[1] + (((q[1] - p[1]) * f) >> 10)), blue_[i] = (uint8_t)(p[2] + (((q[2] - p[2]) * f) >> 10));
  }
  tide_ = deal(65536) * 256;
  for (int32_t i = 0; i < N; i++) {
    start(i);
    cut_[i].wait = FIRST[i];  // the plate is whole when it opens
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&rankK, &cutK, &threadsK, &carryK};
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t w = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f);
    const int32_t to = i == 0 ? (w + 65536) >> 1 : i == 1 ? w >> 2 : i == 2 ? w : (int32_t)((uint32_t)most(0, w - 3932) * 65536u / 61604u), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  if (input.btnPressed[2]) tap_ = YANK, way_ = k_[1] > 40000 ? -1 : 1;
  for (int32_t n = t; n > 0;) {
    const int32_t h = least(n, 10);
    n -= h;
    if (tap_ > 0) push_ += way_ * PULL * h;
    tap_ = most(0, tap_ - h);
    push_ -= ((off_ >> 10) * SPRING + (push_ >> 10) * REST) * h, off_ += (push_ >> 10) * h;
  }
  if (!tap_ && mag(off_) < 1100 && mag(push_) < 4000) off_ = push_ = 0;
  tide_ = (tide_ + TIDE * 256 / 1024 * t) & 16777215;
  const int32_t rank = (k_[0] - 32768) >> 5, rk = mag(rank), cut = clip((k_[1] >> 6) + (off_ >> 6), 0, 1200), carry = ((k_[3] >> 6) * (1946 - (((k_[3] >> 6) * 922) >> 10))) >> 10;  // 1024 to all
  const int32_t cc = (cut * cut) >> 10, bare = 307 + cut + ((cc * 768) >> 10), longer = bare + ((most(0, LONG - bare) * clip((((k_[3] >> 6) - 330) * 1511) >> 10, 0, 1024)) >> 10), wide = 15 + (cut >> 4) + ((most(0, cut - 512) * 330) >> 10), lay = rank < 0 ? least(1147, 461 + ((longer * 563) >> 10)) : bare;
  const int32_t lc = sine(LIE + 16384), lq = sine(LIE), slim = 1024 - ((((rk * (1024 - rk)) >> 10) * DRAWN) >> 8);  // they draw in while they pass one another
  for (int32_t i = 0; i < N; i++) {
    Cut& s = cut_[i];
    const int32_t th = (LIE + ((s.dev * (1024 - rk)) >> 10)) & 65535, c = sine((th + 16384) & 65535), q = sine(th);
    const int32_t n = 2 * i + 1 - N;  // which of the places in line is its own, in halves from the middle
    const int32_t px = W * 8 + (rank < 0 ? (n * SEAM[0] * lc) >> 15 : (-n * RANK[0] * lq + (i & 1 ? 2 : -2) * RANK[2] * lc) >> 15), py = H * 8 + (rank < 0 ? (n * SEAM[0] * lq) >> 15 : (n * RANK[0] * lc + (i & 1 ? 2 : -2) * RANK[2] * lq) >> 15);
    s.c = c, s.q = q, s.x = s.hx + (((px - s.hx) * rk) >> 10), s.y = s.hy + (((py - s.hy) * rk) >> 10);
    const int32_t own = ((rank < 0 ? SEAM[1] : RANK[1]) * lay) >> 10, m0 = (s.l0 * longer) >> 10, m1 = (s.l1 * longer) >> 10, t0 = ((m0 + (((own - m0) * rk) >> 10)) * slim) >> 10, t1 = ((m1 + (((own - m1) * rk) >> 10)) * slim) >> 10;
    if (s.wait > 0) s.wait -= t;
    else if (!s.shut) {
      const int32_t held = (((s.pn * s.pn) >> 10) * (1024 - carry) + ((s.pt * s.pt) >> 10) * carry) >> 10;  // how much light it holds up
      const int32_t run = least(MOST, SLOW + ((((held * FAST) >> 10) * root((s.a + 8) * 6554)) >> 10)) * t;  // 16384 to an LED
      const int32_t r0 = 65536 - s.g0, r1 = 65536 - s.g1;  // and it slows down over the last of its way
      const int32_t o0 = open(i, s.e0 - 32), o1 = open(i, s.e1 + 32);
      s.g0 += least(least(r0, 24 + r0 * t / (t + BRAKE)), ((run * o0) >> 8) * 64 / t0), s.g1 += least(least(r1, 24 + r1 * t / (t + BRAKE)), ((run * o1) >> 8) * 64 / t1);
      s.hold -= s.g0 + s.g1 > 124000 ? t : (t + 2) >> 2;
      if (s.hold < 0) s.shut = 1;
    } else {
      s.zip = least(1024, s.zip + t);
      const int32_t by = ((ZIP * s.zip) >> 10) * t * 64 / (s.side ? t0 : t1);
      if (s.side) s.g0 -= by;
      else s.g1 -= by;
    }
    const int32_t e0 = -((t0 * (s.g0 >> 2)) >> 14), e1 = most(e0, (t1 * (s.g1 >> 2)) >> 14), across = mag(s.pn), along = mag(s.pt), more = most(across, along) + ((least(across, along) * 3) >> 3), to = clip(more, 500, 1740);
    s.met += (to * 16 - s.met) * t / (t + GAPE);
    s.e0 = e0, s.e1 = e1, s.m = (e0 + e1) >> 1;
    if (s.shut && e1 - e0 < 4) start(i), s.e0 = s.e1 = s.m = 0;
    const int32_t a = s.a = most(11, (e1 - e0) >> 1), b = s.b = least((a * 5) >> 3, THIN + ((((a * wide) >> 10) * s.met) >> 14));
    s.f = a * a - b * b, s.foc = root(s.f), s.core = (s.f >> 7) + 64, s.full = least(1024, (e1 - e0) * 21), s.ia = 1048576 / a, s.ib = 1048576 / b;
    const int32_t k = (a * 1024 / (a - b) * s.full) >> 10;
    s.ka = (k * carry) >> 10, s.kb = (k * (1024 - carry)) >> 10;
  }
  const int32_t flow = (LIE - 16384 + ((sine(tide_ >> 8) * SWING) >> 14) + ((carry * 12500) >> 10)) & 65535;  // with the cuts carrying, along them
  jx_ = sine((flow + 16384) & 65535) >> 4, jy_ = sine(flow) >> 4, carry_ = carry;
  for (int32_t i = 0; i < N; i++) {  // what light meets each: the plate's own and what the others turn its way
    Cut& s = cut_[i];
    int32_t vx = jx_ * 3, vy = jy_ * 3;
    const int32_t c = s.c, q = s.q;
    for (int32_t k = 0; k < N; k++) {
      const Cut& l = cut_[k];
      if (k == i || !l.full) continue;
      for (int32_t h = -1; h < 2; h++) {
        const int32_t u = s.m + ((h * s.a * 5) >> 3), dx = s.x + ((u * c) >> 14) - l.x, dy = s.y + ((u * q) >> 14) - l.y;
        const int32_t n = ((dx * l.c + dy * l.q) >> 14) - l.m, w = (dy * l.c - dx * l.q) >> 14, off = least(64, most(mag(n) - l.a, mag(w) - l.b));  // where one slides over another what it does fades, so that nothing leaps
        if (off <= 0) continue;
        int32_t gr, gi, sr, si;
        bend(n, w, l.f, l.core, gr, gi, sr, si);
        const int32_t r = clip(gr, -2000, 2000), m = clip(gi, -2000, 2000);
        vx += (((r * l.e + m * l.o) >> 10) * off) >> 6, vy += (((r * l.o - m * l.e) >> 10) * off) >> 6;
      }
    }
    const int32_t by = on_ ? t * 256 / (t + SHARE) : 256;
    s.pn += ((clip(((vy * c - vx * q) >> 14) / 3, -2250, 2250) - s.pn) * by) >> 8, s.pt += ((clip(((vx * c + vy * q) >> 14) / 3, -2250, 2250) - s.pt) * by) >> 8;
  }
  for (int32_t i = 0; i < N; i++) {
    Cut& s = cut_[i];
    s.glow = least(1434, mag(s.pt)) * carry;
    const int32_t a = s.pa = (s.pt * s.ka) >> 10, b = s.pb = (s.pn * s.kb) >> 10;
    s.e = (a * s.c - b * s.q) >> 14, s.o = (a * s.q + b * s.c) >> 14;
  }
  lag_ = t * 256 / (t + TRAIL), on_ = 1;
}

template <bool V> static void lattice(int32_t j) {  // what each cut does to the light at rows j + 1 and j + 2 of the lattice, and all of them together. j is even
  for (int32_t r = most(0, j + 1); r < j + 3; r++) {
    int32_t* const at = sum_[0] + (r & (ROWS - 1)) * NX;
    for (int32_t i = 0; i < NX; i++) at[i] = jx_, at[i + ROWS * NX] = jy_, at[i + ROWS * NX * 2] = (jx_ * (r * CELL - 64) - jy_ * (i * CELL - 32)) >> 3;
  }
  for (int32_t l = 0; l < N; l++) {
    const Cut& s = cut_[l];
    if (!s.full) continue;
    const int32_t c = s.c, q = s.q, e = s.e, w = s.o, pa = s.pa, pb = s.pb, f = s.f, core = s.core, in = s.foc - REACH, out = s.foc + REACH;
    for (int32_t kind = 0; kind < 5; kind++) {  // every other one both ways first, then the ones in the middle of four of those, then the ones between two
      const int32_t row = kind == 0 ? (j < 0 ? 0 : -1) : kind == 1 ? j + 4 : kind == 2 ? j + 3 : kind == 3 ? j + 2 : j + 1, odd = kind == 2 || kind == 3 ? 1 : 0;
      if (row < 0 || row > NY) continue;
      const int32_t o = ((row & (ROWS - 1)) * N + l) * NX, a = ((most(0, row - 1) & (ROWS - 1)) * N + l) * NX, b = (((row + 1) & (ROWS - 1)) * N + l) * NX, dy = row * CELL * 16 - s.y, sc = c * CELL * 32, sq = q * CELL * 32;
      const int32_t strip = (kind == 2 ? 64 * (mag(c) + mag(q)) >> 14 : 64 * most(mag(c), mag(q)) >> 14) + 4, first = kind < 2 || (kind == 3 && (row == 0 || row == NY)) ? 99 : kind == 4 ? 1 : 0, last = kind == 4 ? NX - 1 : NX;  // the ones at the edge have no four neighbours
      int32_t x = dy * q - s.x * c - s.m * 16384 + odd * (sc >> 1), y = dy * c + s.x * q - odd * (sq >> 1);
      for (int32_t i = odd; i < NX; i += 2, x += sc, y -= sq) {
        const int32_t u = x >> 14, v = y >> 14, au = mag(u), av = mag(v);
        if (i >= first && i < last && (av >= REACH || au >= out || (av >= strip && au <= in))) {
          if (kind == 2) {
            vx_[o + i] = (vx_[a + i - 1] + vx_[a + i + 1] + vx_[b + i - 1] + vx_[b + i + 1]) >> 2, vy_[o + i] = (vy_[a + i - 1] + vy_[a + i + 1] + vy_[b + i - 1] + vy_[b + i + 1]) >> 2;
            if (V) v_[o + i] = (v_[a + i - 1] + v_[a + i + 1] + v_[b + i - 1] + v_[b + i + 1]) >> 2;
          } else {
            vx_[o + i] = (vx_[a + i] + vx_[b + i] + vx_[o + i - 1] + vx_[o + i + 1]) >> 2, vy_[o + i] = (vy_[a + i] + vy_[b + i] + vy_[o + i - 1] + vy_[o + i + 1]) >> 2;
            if (V) v_[o + i] = (v_[a + i] + v_[b + i] + v_[o + i - 1] + v_[o + i + 1]) >> 2;
          }
          continue;
        }
        int32_t gr, gi, sr, si;
        bend(u, v, f, core, gr, gi, sr, si);
        vx_[o + i] = (gr * e + gi * w) >> 10, vy_[o + i] = (gr * w - gi * e) >> 10;
        if (V) v_[o + i] = (pa * si - pb * sr) >> 10;
      }
    }
    for (int32_t r = most(0, j + 1); r < j + 3; r++) {
      const int32_t to = (r & (ROWS - 1)) * NX, o = ((r & (ROWS - 1)) * N + l) * NX;
      for (int32_t i = 0; i < NX; i++) {
        sum_[0][to + i] += vx_[o + i], sum_[1][to + i] += vy_[o + i];
        if (V) sum_[2][to + i] += v_[o + i];
      }
    }
  }
  if (V) for (int32_t r = most(0, j + 1); r < j + 3; r++) {  // a thread that runs faster than three a second past one LED smears, so that it does not flicker
    const int32_t *const now = sum_[2] + (r & (ROWS - 1)) * NX;
    int32_t *const was = trail_ + r * NX, *const to = sharp_ + (r & (ROWS - 1)) * NX;
    for (int32_t i = 0; i < NX; i++) {
      const int32_t at = now[i] * 16, n = was[i] = combing_ ? was[i] + (((at - was[i]) * lag_) >> 8) : at;
      to[i] = clip(((GONE - ((mag(at - n) >> 4) * blur_ >> 10)) * 37) >> 4, 0, 256);
    }
  }
}

static void mark() {  // which squares are so close to a cut that the light does not run straight across them, and which lie over it
  memset(near_, 0, sizeof(near_)), memset(over_, 0, sizeof(over_)), memset(split_, 0, sizeof(split_)), memset(bent_, 0, sizeof(bent_)), memset(deep_, 0, sizeof(deep_));
  for (int32_t l = 0; l < N; l++) {
    const Cut& s = cut_[l];
    if (!s.full) continue;
    const int32_t c = s.c, q = s.q, mc = mag(c), mq = mag(q), la = s.a + BENT, lb = most(s.b + 45, BENT), px = s.x + ((s.m * c) >> 14), py = s.y + ((s.m * q) >> 14), ex = (la * mc + lb * mq) >> 14, ey = (la * mq + lb * mc) >> 14;
    const int32_t i0 = clip((px - ex - 24) >> 6, 0, NX - 1), i1 = clip((px + ex + 40) >> 6, 0, NX - 1), j0 = clip((py - ey - 24) >> 6, 0, NY), j1 = clip((py + ey + 40) >> 6, 0, NY);
    const int32_t add = 24 * (c + q), less = 24 * (c - q);
    for (int32_t j = j0; j < j1; j++) {
      int32_t u = (i0 * 64 + 24 - px) * c + (j * 64 + 24 - py) * q, w = (j * 64 + 24 - py) * c - (i0 * 64 + 24 - px) * q;
      for (int32_t i = i0; i < i1; i++, u += c * 64, w -= q * 64) {
        const int32_t au = mag(u >> 14), aw = mag(w >> 14), o = j * (NX - 1) + i;
        const int32_t tu = mag(au - s.foc);
        if (aw < TIP && tu < TIP && aw * aw + tu * tu < TIP * TIP) near_[o] |= 1 << l;
        else {
          if (aw < 46 && au < s.foc) split_[o] |= 1 << l;
          if (aw < BENT && tu < BENT && aw * aw + tu * tu < BENT * BENT) bent_[o] |= 1 << l;
        }
        if (au < s.a + 45 && aw < s.b + 45) {
          const int32_t t = (((most(0, au - 34) * s.ia) >> 10) * s.b) >> 10;
          if (aw < root(s.b * s.b + s.b * 20 - t * t) + 36) over_[o] |= 1 << l;
          bool in = s.b > 40 && au < s.a && aw < s.b;  // and whether all four corners of it do
          for (int32_t n = 0; in && n < 4; n++) {
            const int32_t cu = (n < 2 ? n ? u + add : u - add : n & 1 ? u + less : u - less) >> 14, cw = (n < 2 ? n ? w + less : w - less : n & 1 ? w - add : w + add) >> 14, e = (cu * s.ia) >> 10, g = (cw * s.ib) >> 10;
            in = mag(cu) < s.a - 7 && (((1048576 - e * e - g * g) >> 10) * s.b) >> 7 > 264 - EDGE;
          }
          if (in) deep_[o] |= 1 << l;
        }
      }
    }
  }
}

static inline void light(int32_t x, int32_t y, int32_t b) { PFCanvas::setPixel(x, y, red_[b + SPARE], green_[b + SPARE], blue_[b + SPARE]); }
static inline int32_t level(int32_t vx, int32_t vy) {  // how many steps of light that is
  const int32_t d = vx * vx + vy * vy + 256, z = 31 - __builtin_clz((uint32_t)d);
  return (z << 6) + (d >> (z - 6)) - 576;
}

static const int8_t BOW[4] = {0, 3, 4, 3};
static int32_t px_[16], py_[16], pv_[16], ps_[16], hole_[16], wire_[16];  // the sixteen LEDs of one square
static inline void across(int32_t a, int32_t b, int32_t c, int32_t d, int32_t bow, int32_t* to) {  // straight on between four corners, 16 to one, and bowed out between them
  d = (d - c) - (b - a), c = (c - a) * 4, b = (b - a) * 4, a *= 16, bow *= 2;
  for (int32_t f = 0; f < CELL; f++, a += c, b += d, to += CELL) {
    const int32_t x = a - bow * BOW[f];
    to[0] += x >> 4, to[1] += (x + b + bow * 3) >> 4, to[2] += (x + b * 2 + bow * 4) >> 4, to[3] += (x + b * 3 + bow * 3) >> 4;
  }
}
static __attribute__((noinline)) void holes(int32_t x0, int32_t y0, int32_t mo) {  // how much of each LED of a square lies in a cut, and how bright that carries
  const bool carry = carry_;
      memset(hole_, 0, sizeof(hole_)), memset(wire_, 0, sizeof(wire_));
      for (int32_t l = 0; mo >> l; l++) {
        if (!(mo >> l & 1)) continue;
        const Cut& s = cut_[l];
        const int32_t u0 = x0 * 16 - s.x, w0 = y0 * 16 - s.y, far = s.b + 10, c = s.c * 16, q = s.q * 16;
        int32_t x = u0 * s.c + w0 * s.q - s.m * 16384, y = w0 * s.c - u0 * s.q;
        for (int32_t f = 0, o = 0; f < CELL; f++, x += q - c * CELL, y += c + q * CELL)
        for (int32_t h = 0; h < CELL; h++, o++, x += c, y -= q) {
          const int32_t w = y >> 14;
          if (mag(w) > far) continue;
          const int32_t u = x >> 14, ua = (u * s.ia) >> 10, ub = (w * s.ib) >> 10, past = least((s.a + 10 - mag(u)) * 16, ((((1048576 - ua * ua - ub * ub) >> 10) * s.b) >> 7) + EDGE);
          if (past <= 0) continue;
          hole_[o] = most(hole_[o], (least(256, past) * s.full) >> 10);
          if (carry) wire_[o] = most(wire_[o], (dome_[least(64, mag(ua) >> 4)] * s.glow) >> 18);
        }
      }
}
template <bool V> static __attribute__((noinline)) void special(int32_t i, int32_t j, int32_t up, int32_t down, int32_t mn, int32_t mo, int32_t ms, int32_t mb) {
  const int32_t x0 = i * CELL, y0 = j * CELL;
  if (mo) holes(x0, y0, mo);
  int32_t g[3][5];  // the four corners, and how far the light bows out between them
  for (int32_t k = 0; k < (V ? 3 : 2); k++) g[k][0] = sum_[k][up + i], g[k][1] = sum_[k][up + i + 1], g[k][2] = sum_[k][down + i], g[k][3] = sum_[k][down + i + 1], g[k][4] = 0;
  memset(px_, 0, sizeof(px_)), memset(py_, 0, sizeof(py_));
  if (V) memset(pv_, 0, sizeof(pv_));
  for (int32_t l = 0, all = mn | ms | mb; all >> l; l++) {
    if (!(all >> l & 1)) continue;
    const Cut& s = cut_[l];
    const int32_t o = up * N + l * NX + i, n = down * N + l * NX + i;
    const int32_t u = x0 * 16 - s.x, w = y0 * 16 - s.y, c = s.c * 16, q = s.q * 16;
    int32_t x = u * s.c + w * s.q - s.m * 16384, y = w * s.c - u * s.q, mid[3] = {0, 0, 0};
    if (mb >> l & 1) {  // what it is halfway along the upper side
      int32_t gr, gi, sr, si;
      bend((x + c * 2) >> 14, (y - q * 2) >> 14, s.f, s.core, gr, gi, sr, si);
      mid[0] = (gr * s.e + gi * s.o) >> 10, mid[1] = (gr * s.o - gi * s.e) >> 10;
      if (V) mid[2] = (s.pa * si - s.pb * sr) >> 10;
      if (!(ms >> l & 1)) {
        g[0][4] += mid[0] * 2 - vx_[o] - vx_[o + 1], g[1][4] += mid[1] * 2 - vy_[o] - vy_[o + 1];
        if (V) g[2][4] += mid[2] * 2 - v_[o] - v_[o + 1];
        continue;
      }
    }
    const int32_t own[3][4] = {{vx_[o], vx_[o + 1], vx_[n], vx_[n + 1]}, {vy_[o], vy_[o + 1], vy_[n], vy_[n + 1]}, {v_[o], v_[o + 1], v_[n], v_[n + 1]}};
    for (int32_t k = 0; k < (V ? 3 : 2); k++) for (int32_t e = 0; e < 4; e++) g[k][e] -= own[k][e];
    if (mn >> l & 1) {
      for (int32_t f = 0, t = 0; f < CELL; f++, x += q - c * CELL, y += c + q * CELL)
      for (int32_t h = 0; h < CELL; h++, t++, x += c, y -= q) {
        if (mo && hole_[t] == 256) continue;
        int32_t gr, gi, sr, si;
        bend(x >> 14, y >> 14, s.f, s.core, gr, gi, sr, si);
        px_[t] += (gr * s.e + gi * s.o) >> 10, py_[t] += (gr * s.o - gi * s.e) >> 10;
        if (V) pv_[t] += (s.pa * si - s.pb * sr) >> 10;
      }
      continue;
    }
    // The cut runs through this square. The light on the side of its first corner runs straight on, and on the other side it is the same turned about.
    const bool first = y < 0;
    int32_t t[3][5];
    for (int32_t e = 0; e < 5; e++) {
      const int32_t right = e == 4 ? 2 : (e & 1) * 4, below = e == 4 ? 0 : (e >> 1) * 4, gx = x + right * c + below * q, gy = y + below * c - right * q;
      const bool turn = (gy < 0) != first;
      for (int32_t k = 0; k < (V ? 3 : 2); k++) {
        const int32_t a = e == 4 ? mid[k] : own[k][e];
        t[k][e] = turn ? -a - (k == 0 ? 2 * s.e : k == 1 ? 2 * s.o : (s.pa * (gy >> 14) - s.pb * (gx >> 14)) >> 6) : a;
      }
    }
    for (int32_t k = 0; k < (V ? 3 : 2); k++) {
      int32_t* const a = t[k];
      a[4] = mb >> l & 1 ? (a[4] * 2 - a[0] - a[1]) * 2 : 0, a[3] = a[3] - a[2] - a[1] + a[0], a[1] = (a[1] - a[0]) * 4, a[2] = (a[2] - a[0]) * 4, a[0] *= 16;
    }
    const int32_t here = y, ex = 2 * s.e, ey = 2 * s.o;
    for (int32_t f = 0, o = 0; f < CELL; f++, x += q - c * CELL, y += c + q * CELL) {
      int32_t ax = t[0][0] + t[0][2] * f - t[0][4] * BOW[f], ay = t[1][0] + t[1][2] * f - t[1][4] * BOW[f], ap = 0, dp = 0;
      const int32_t dx = t[0][1] + t[0][3] * f, dy = t[1][1] + t[1][3] * f;
      if (V) ap = t[2][0] + t[2][2] * f - t[2][4] * BOW[f], dp = t[2][1] + t[2][3] * f;
      for (int32_t h = 0; h < CELL; h++, o++, x += c, y -= q, ax += dx, ay += dy, ap += dp) {
        const int32_t turn = (y ^ here) >> 31;  // -1 on the other side
        px_[o] += ((((ax + t[0][4] * BOW[h]) >> 4) + (ex & turn)) ^ turn) - turn, py_[o] += ((((ay + t[1][4] * BOW[h]) >> 4) + (ey & turn)) ^ turn) - turn;
        if (V) pv_[o] += ((((ap + t[2][4] * BOW[h]) >> 4) + (((s.pa * (y >> 14) - s.pb * (x >> 14)) >> 6) & turn)) ^ turn) - turn;
      }
    }
  }
  across(g[0][0], g[0][1], g[0][2], g[0][3], g[0][4], px_), across(g[1][0], g[1][1], g[1][2], g[1][3], g[1][4], py_);
  if (V) across(g[2][0], g[2][1], g[2][2], g[2][3], g[2][4], pv_), memset(ps_, 0, sizeof(ps_)), across(sharp_[up + i], sharp_[up + i + 1], sharp_[down + i], sharp_[down + i + 1], 0, ps_);
  if (!mo) {
    for (int32_t f = 0, e = 0; f < CELL; f++)
      for (int32_t h = 0, row = y0 + f; h < CELL; h++, e++) {
        const int32_t at = level(clip(px_[e], -20000, 20000), clip(py_[e], -20000, 20000));
        int32_t b = light_[at];
        if (V) b += (thread_[((pv_[e] * PITCH) >> 8) & 511] * ((comb_[at] * ps_[e]) >> 8)) >> 14;
        light(x0 + h, row, b);
      }
    return;
  }
  if (mn) for (int32_t e = 0; e < 16; e++) px_[e] = clip(px_[e], -20000, 20000), py_[e] = clip(py_[e], -20000, 20000);
  for (int32_t f = 0, e = 0; f < CELL; f++)
#pragma GCC unroll 4
      for (int32_t h = 0, row = y0 + f; h < CELL; h++, e++) {
    int32_t b = 0;
    const int32_t shut = hole_[e];
    if (shut < 256) {
      const int32_t at = level(px_[e], py_[e]);
      b = light_[at];
      if (V) b += (thread_[((pv_[e] * PITCH) >> 8) & 511] * ((comb_[at] * ps_[e]) >> 8)) >> 14;
    }
    if (shut) b = (clip(b, 0, 1023) * (256 - shut) + least(1023, wire_[e]) * shut) >> 8;
    light(x0 + h, row, b);
  }
}
template <bool V> static void paint() {
  const int32_t carry = carry_;
  lattice<V>(-2);
  for (int32_t j = 0; j < NY; j++) {
    const int32_t up = (j & (ROWS - 1)) * NX, down = ((j + 1) & (ROWS - 1)) * NX;
    if (!(j & 1)) lattice<V>(j);
    int32_t left = -1, at_[CELL], keen_[CELL];  // how bright the last square was along its right side, and how much of that its threads may move
    for (int32_t i = 0; i < NX - 1; i++) {
      const int32_t ua = up + i, da = down + i, sq = j * (NX - 1) + i, mn = near_[sq], mo = over_[sq], ms = split_[sq], mb = bent_[sq], x0 = i * CELL, y0 = j * CELL;
      if (deep_[sq] && (!carry || deep_[sq] == mo)) {  // all of it lies in the open part of a cut
        memset(wire_, 0, sizeof(wire_));
        if (carry) for (int32_t l = 0; mo >> l; l++) {
          if (!(mo >> l & 1)) continue;
          const Cut& s = cut_[l];
          const int32_t c = s.c * 16, q = s.q * 16, ia = s.ia, by = s.glow;
          int32_t x = (x0 * 16 - s.x) * s.c + (y0 * 16 - s.y) * s.q - s.m * 16384;
          for (int32_t f = 0, o = 0; f < CELL; f++, x += q - c * CELL)
      for (int32_t h = 0; h < CELL; h++, o++, x += c) wire_[o] = most(wire_[o], (dome_[least(64, mag((x >> 14) * ia) >> 14)] * by) >> 18);
        }
        for (int32_t f = 0, o = 0; f < CELL; f++)
      for (int32_t h = 0, row = y0 + f; h < CELL; h++, o++) {
          const int32_t b = least(1023, wire_[o]);
          light(x0 + h, row, b);
        }
        continue;
      }
      if (mn | ms | mb) {
        special<V>(i, j, up, down, mn, mo, ms, mb);
        continue;
      }
      int32_t xa = sum_[0][ua], xb = sum_[0][ua + 1], xc = sum_[0][da], xd = sum_[0][da + 1], ya = sum_[1][ua], yb = sum_[1][ua + 1], yc = sum_[1][da], yd = sum_[1][da + 1], pa = 0, pb = 0, pc = 0, pd = 0;
      if (V) pa = sum_[2][ua], pb = sum_[2][ua + 1], pc = sum_[2][da], pd = sum_[2][da + 1];
      if (mo) holes(x0, y0, mo);
      if (left != i) for (int32_t f = 0; f < CELL; f++) {
        at_[f] = level((xa * 4 + (xc - xa) * f) >> 2, (ya * 4 + (yc - ya) * f) >> 2);
        if (V) keen_[f] = (comb_[at_[f]] * (sharp_[ua] * 4 + (sharp_[da] - sharp_[ua]) * f)) >> 10;
      }
      left = i + 1;
      for (int32_t f = 0; f < CELL; f++) {
        const int32_t a = at_[f], z = at_[f] = level((xb * 4 + (xd - xb) * f) >> 2, (yb * 4 + (yd - yb) * f) >> 2), row = y0 + f;
        int32_t b = light_[a] * 4;
        const int32_t db = light_[z] - light_[a], c0 = V ? keen_[f] : 0, c1 = V ? keen_[f] = (comb_[z] * (sharp_[ua + 1] * 4 + (sharp_[da + 1] - sharp_[ua + 1]) * f)) >> 10 : 0;
        if (mo) {  // the flank of an opening
          int32_t p = V ? (pa * 4 + (pc - pa) * f) * PITCH : 0, c = c0 * 4;
          const int32_t dp = V ? ((pb * 4 + (pd - pb) * f) * PITCH - p) >> 2 : 0, dc = c1 - c0;
#pragma GCC unroll 4
          for (int32_t h = 0; h < CELL; h++, b += db, p += dp, c += dc) {
            const int32_t shut = hole_[f * CELL + h], lit = V ? clip((b + ((thread_[(p >> 10) & 511] * c) >> 14)) >> 2, 0, 1023) : b >> 2;
            light(x0 + h, row, (lit * (256 - shut) + least(1023, wire_[f * CELL + h]) * shut) >> 8);
          }
        } else if (V) {
          int32_t p = (pa * 4 + (pc - pa) * f) * PITCH, c = c0 * 4;
          const int32_t dp = ((pb * 4 + (pd - pb) * f) * PITCH - p) >> 2, dc = c1 - c0;
#pragma GCC unroll 4
          for (int32_t h = 0; h < CELL; h++, b += db, p += dp, c += dc) {
            light(x0 + h, row, (b + ((thread_[(p >> 10) & 511] * c) >> 14)) >> 2);
          }
        } else
#pragma GCC unroll 4
          for (int32_t h = 0; h < CELL; h++, b += db) light(x0 + h, row, b >> 2);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k2 = k_[2] >> 6, k3 = k_[3] >> 6, carry = carry_;
  if (k3 != lit_ || k2 != combed_) {
    const int32_t up = clip(((k3 - 400) * 1681) >> 10, 0, 1024), fall = ((carry * 213) >> 10) - 21 - ((up * 40) >> 10), by = 166 + (carry >> 3) + ((up * 530) >> 10), top = (1024 - ((up * 250) >> 10)) * 1023;  // from two fifths up the light wells out of the ends of the cuts
    const int32_t deep = (k2 * (2253 - ((k2 * 1229) >> 10))) >> 10;  // the first clicks do the most
    const int32_t out = clip(((k2 - 400) * 1681) >> 10, 0, 1024), high = 1331 + ((out * 100) >> 10), low = 100 - ((out * 80) >> 10), mean = 1024 - low - ((high * (2048 - out) * 3) >> 14);  // and the upper ones put out every other thread where it is
    blur_ = 1024 - (out >> 1);
    for (int32_t i = 0; i < STEPS; i++) {  // how bright each step of light is, 1023 to the most. The more the cuts carry, the darker the plate
      const int32_t y = fall - (((i - ONE) * by) >> 8), f = y & 63, p = 1024 + ((f * (43024 + f * 352)) >> 12), n = y >> 6;  // 1024 to one
      const int32_t b = n > 9 ? 0 : top / (1024 + (n < 0 ? p >> least(20, -n) : p << n));
      comb_[i] = (int16_t)((b * clip(DENSE - i * 2, 40, 256)) >> 4), light_[i] = (int16_t)(b - ((((mean * deep) >> 10) * comb_[i]) >> 14));
    }
    for (int32_t i = 0; i < 512; i++) {  // and how much brighter or darker a thread is than that, from the middle of one to the next but one
      const int32_t c = (sine((i * 256 + 16384) & 65535) + 16384) >> 5, n = (c * c) >> 10;  // 1024 in the middle of a thread
      thread_[i] = (int16_t)((((n * (i > 127 && i < 384 ? (high * (1024 - out)) >> 10 : high)) >> 10) + low + mean - 1024) * deep >> 10);
    }
    lit_ = k3, combed_ = k2;
  }
  mark();
  if (k2) paint<true>();
  else paint<false>();
  combing_ = k2 > 0;
  PFCanvas::present();
}
}  // namespace CurrentCrowding
