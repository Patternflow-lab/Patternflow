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
// Cost. What a cut does to the light is the root of a complex number, three
// roots and three divisions. The roots come from a table of 193 steps. Away
// from the cuts the light is worked out at every fourth LED both ways and runs
// on straight between them. Only in the squares beside a cut is it worked out
// at every LED, for that cut alone, and an LED in the open part of a cut is
// passed over. All of it is static, 9 KB.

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
constexpr int32_t N = 6, CELL = 4, NX = W / CELL + 1, NY = H / CELL;  // how many cuts, and how far apart the LEDs are at which the light is worked out. Between those it runs on straight, except beside a cut
constexpr int32_t LIE = 11786, STRAY = 3760, SWING = 4000, TIDE = 2700;  // which way the cuts lie, 65536 to all round, how far apart two may lie, how far the light swings to either side of straight across them, and how fast, 65536 to there and back in a second
constexpr int32_t BAND = 20, SHORT[3] = {112, 96, 432};  // how far a cut runs to each side of where it starts, 16 to an LED: at least, what chance adds and what luck adds, and how far down the panel from its own place it may start, LEDs
constexpr int32_t SLOW = 80, FAST = 736, MOST = 1760, BRAKE = 100;  // how fast an end runs, 16 to an LED: when no light is held up, what the light adds, and at most, in a second, and how soon it stops, 1024 to a second
constexpr int32_t ZIP = 700, HOLD[2] = {1300, 3000}, WAIT[2] = {100, 2400}, FIRST[6] = {500, 1500, 60, 2300, 1000, 1900};  // how long a cut stays, at least and what chance adds, how long until the next, at least and what bad luck adds, and until each of the first, 1024 to a second, and how fast it zips shut, LEDs in a second, 16 to one
constexpr int32_t DRAWN = 400, SEAM[2] = {376, 154}, RANK[3] = {200, 544, 320};  // the place of each cut end to end: how far from one to the next and how long to each side. And side by side: how far apart, how long and how far every other one is shifted, 16 to an LED, and how much shorter they are halfway there, 1024 to all
constexpr int32_t THIN = 5, EDGE = 154, NEAR[2] = {128, 96};  // half the width of a hairline, 16 to an LED, how far past its edge a cut still darkens, 256 to an LED, and how far from a cut every LED is worked out, along it and across, 16 to an LED
constexpr int32_t YANK = 150, PULL = 1900, SPRING = 80, REST = 11, GAPE = 130, SHARE = 60;  // how long a tap pulls, 1024 to a second, how hard, how hard it is pulled back and how soon it is at rest, how long a cut takes to gape when more light meets it, and how long the light takes to find its way round, 1024 to a second
constexpr int32_t STEPS = 1280, ONE = 768, PITCH = 78, DENSE = 2112;  // how many steps of light the tables have, 64 to twice as much, which of them the light in a whole plate is, how close the threads lie, 256 to three and a quarter LEDs, and from where on they run together because they are closer than the LEDs
constexpr uint8_t COLOURS[6][3] = {{0, 0, 0}, {20, 0, 90}, {90, 40, 220}, {215, 170, 255}, {255, 245, 250}, {255, 190, 60}};  // what a fifth more of the light each time looks like

float rankK = 0.0f, cutK = 2.0f, threadsK = 0.0f, carryK = 0.06f;  // where the Lab opens them

struct Cut {  // where it starts, how it lies, how far it may run each way and how far it has, 65536 to all of it, whether it is on its way shut, and how long it stays
  int32_t hx, hy, dev, l0, l1, g0, g1, shut, hold, wait, side, zip;
  int32_t x, y, c, q, e0, e1, m, a, b, f, full, met, pn, pt, e, o, ka, kb, ia, ib, pa, pb;  // and in this frame: its place, its ends, its middle, half its length and width, where its light bends round, how much of a cut it is yet, how much light meets it across and along, 1024 to one, and what that does to the plate
};
static Cut cut_[N];
static int32_t vx_[2 * N * NX], vy_[2 * N * NX], v_[2 * N * NX];  // what each cut does to the light at two rows of the lattice
static int32_t roots_[194];
static int16_t dome_[65], light_[STEPS], thread_[256];
static uint8_t red_[1024], green_[1024], blue_[1024];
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
  const int32_t by = __builtin_clz((uint32_t)n) & 30;
  const uint32_t m = (uint32_t)n << by;
  const int32_t* const r = roots_ + (m >> 24) - 64;
  return (r[0] + (((r[1] - r[0]) * (int32_t)((m >> 16) & 255)) >> 8)) >> (by >> 1);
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
static inline void bend(int32_t x, int32_t y, int32_t f, int32_t& gr, int32_t& gi, int32_t& sr, int32_t& si) {
  const int32_t ar = x * x - y * y - f, ai = mag(2 * x * y), ma = mag(ar), by = most(0, 17 - __builtin_clz((uint32_t)(ma | ai | 1))), p = ma >> by, q = ai >> by, r = root(p * p + q * q) << by;
  const int32_t big = root(((r + ma) >> 1) << 6), small = big ? (ai << 5) / big : 0;
  const int32_t u = ar < 0 ? small : big, v = ar < 0 ? big : small;
  const int32_t a = x < 0 ? -u : u, b = y < 0 ? -v : v, c = x * 8 - a, d = y * 8 - b, m = c * a + d * b, n = d * a - c * b;
  sr = -c, si = -d;
  if (r < 4096) gr = clip(m * 16 / (r + 14), -12000, 12000), gi = clip(n * 16 / (r + 14), -12000, 12000);
  else gr = m / (r >> 4), gi = n / (r >> 4);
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
  on_ = part_ = tap_ = off_ = push_ = jx_ = jy_ = carry_ = 0, way_ = 1, lit_ = combed_ = -1;
  memset(cut_, 0, sizeof(cut_));
  for (int32_t i = 0; i < 194; i++) roots_[i] = slow((uint32_t)(i + 64) * 4194304u) * 2;  // 65536 to the root of 4294967296
  for (int32_t i = 0; i <= 64; i++) dome_[i] = (int16_t)slow((4096 - i * i) * 16);  // 256 to all
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t at = i * 5, n = least(4, at >> 10), f = at - n * 1024;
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
  const int32_t cc = (cut * cut) >> 10, longer = 307 + cut + ((cc * 768) >> 10), wide = 15 + (cut >> 4) + ((most(0, cut - 512) * 330) >> 10), lay = rank < 0 ? least(1147, 461 + ((longer * 563) >> 10)) : longer;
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
    s.f = a * a - b * b, s.full = least(1024, (e1 - e0) * 21), s.ia = 1048576 / a, s.ib = 1048576 / b;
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
        bend(n, w, l.f, gr, gi, sr, si);
        const int32_t r = clip(gr, -2000, 2000), m = clip(gi, -2000, 2000);
        vx += (((r * l.e + m * l.o) >> 10) * off) >> 6, vy += (((r * l.o - m * l.e) >> 10) * off) >> 6;
      }
    }
    const int32_t by = on_ ? t * 256 / (t + SHARE) : 256;
    s.pn += ((clip(((vy * c - vx * q) >> 14) / 3, -2250, 2250) - s.pn) * by) >> 8, s.pt += ((clip(((vx * c + vy * q) >> 14) / 3, -2250, 2250) - s.pt) * by) >> 8;
  }
  for (int32_t i = 0; i < N; i++) {
    Cut& s = cut_[i];
    const int32_t a = s.pa = (s.pt * s.ka) >> 10, b = s.pb = (s.pn * s.kb) >> 10;
    s.e = (a * s.c - b * s.q) >> 14, s.o = (a * s.q + b * s.c) >> 14;
  }
  on_ = 1;
}

static void lattice(int32_t j, int32_t to) {  // what each cut does to the light at one row of the lattice
  for (int32_t l = 0, o = to; l < N; l++) {
    const Cut& s = cut_[l];
    if (!s.full) {
      memset(vx_ + o, 0, NX * sizeof(int32_t)), memset(vy_ + o, 0, NX * sizeof(int32_t)), memset(v_ + o, 0, NX * sizeof(int32_t));
      o += NX;
      continue;
    }
    const int32_t c = s.c, q = s.q, e = s.e, w = s.o, a = s.pa, b = s.pb, dy = j * CELL * 16 - s.y, m = s.m, f = s.f;
    for (int32_t i = 0; i < NX; i++, o++) {
      const int32_t dx = i * CELL * 16 - s.x;
      int32_t gr, gi, sr, si;
      bend(((dx * c + dy * q) >> 14) - m, (dy * c - dx * q) >> 14, f, gr, gi, sr, si);
      vx_[o] = (gr * e + gi * w) >> 10, vy_[o] = (gr * w - gi * e) >> 10, v_[o] = (a * si - b * sr) >> 10;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k2 = k_[2] >> 6, jx = jx_, jy = jy_, carry = carry_;
  if (carry != lit_) {  // how bright each step of light is, 1023 to the most. The more the cuts carry, the darker the plate
    const int32_t fall = ((carry * 213) >> 10) - 21, by = 166 + (carry >> 3);
    for (int32_t i = 0; i < STEPS; i++) {
      const int32_t y = fall - (((i - ONE) * by) >> 8), f = y & 63, p = 1024 + ((f * (43024 + f * 352)) >> 12), n = y >> 6;  // 1024 to one
      light_[i] = (int16_t)(n > 9 ? 0 : 1047552 / (1024 + (n < 0 ? p >> least(20, -n) : p << n)));
    }
    lit_ = carry;
  }
  if (k2 != combed_) {
    const int32_t deep = (k2 * (2253 - ((k2 * 1229) >> 10))) >> 10;  // the first clicks do the most
    for (int32_t i = 0; i < 256; i++) {
      const int32_t c = (sine((i * 256 + 16384) & 65535) + 16384) >> 5, n = (c * c) >> 10;  // 1024 in the middle of a thread
      thread_[i] = (int16_t)(1024 + (((100 + ((n * 1331) >> 10) - 1024) * deep) >> 10));
    }
    combed_ = k2;
  }
  int32_t near[N], xs[N], ys[N];
  lattice(0, 0);
  for (int32_t j = 0; j < NY; j++) {
    const int32_t up = (j & 1) * N * NX, down = N * NX - up, cy = j * CELL * 16 + 24;
    lattice(j + 1, down);
    for (int32_t i = 0; i < NX - 1; i++) {
      int32_t count = 0;
      const int32_t cx = i * CELL * 16 + 24, v0 = (jx * (j * CELL - 64) - jy * (i * CELL - 32)) >> 3;
      int32_t xa = jx, xb = jx, xc = jx, xd = jx, ya = jy, yb = jy, yc = jy, yd = jy, pa = v0, pb = v0 - (jy >> 1), pc = v0 + (jx >> 1), pd = pb + (jx >> 1);
      for (int32_t l = 0, o = up + i, n = down + i; l < N; l++, o += NX, n += NX) {
        const Cut& s = cut_[l];
        if (!s.full) continue;
        const int32_t dx = cx - s.x, dy = cy - s.y, u = ((dx * s.c + dy * s.q) >> 14) - s.m, w = (dy * s.c - dx * s.q) >> 14;
        if (mag(u) < s.a + NEAR[0] && mag(w) < s.b + NEAR[1]) {
          near[count++] = l;
          continue;
        }
        xa += vx_[o], xb += vx_[o + 1], xc += vx_[n], xd += vx_[n + 1], ya += vy_[o], yb += vy_[o + 1], yc += vy_[n], yd += vy_[n + 1], pa += v_[o], pb += v_[o + 1], pc += v_[n], pd += v_[n + 1];
      }
      for (int32_t f = 0; f < CELL; f++) {
        int32_t x = xa * 4 + (xc - xa) * f, y = ya * 4 + (yc - ya) * f, p = pa * 4 + (pc - pa) * f;
        const int32_t dx = (xb * 4 + (xd - xb) * f - x) >> 2, dy = (yb * 4 + (yd - yb) * f - y) >> 2, dp = (pb * 4 + (pd - pb) * f - p) >> 2, row = j * CELL + f;
        for (int32_t n = 0; n < count; n++) {
          const Cut& s = cut_[near[n]];
          const int32_t u = i * CELL * 16 - s.x, w = row * 16 - s.y;
          xs[n] = u * s.c + w * s.q - s.m * 16384, ys[n] = w * s.c - u * s.q;
        }
        for (int32_t h = 0; h < CELL; h++, x += dx, y += dy, p += dp) {
          int32_t vx = x >> 2, vy = y >> 2, v = p >> 2, hole = 0, wire = 0;
          for (int32_t n = 0; n < count; n++) {
            const Cut& s = cut_[near[n]];
            const int32_t u = xs[n] >> 14, w = ys[n] >> 14;
            xs[n] += s.c * 16, ys[n] -= s.q * 16;
            if (hole == 256) continue;
            const int32_t ua = (u * s.ia) >> 10, ub = (w * s.ib) >> 10, past = ((((1048576 - ua * ua - ub * ub) >> 10) * s.b) >> 7) + EDGE;
            if (past > 0) {
              const int32_t all = (least(256, past) * s.full) >> 10;
              if (all > hole) hole = all;
              if (carry) wire = most(wire, (dome_[least(64, mag(ua) >> 4)] * least(1434, mag(s.pt)) * carry) >> 18);
              if (hole == 256) continue;
            }
            int32_t gr, gi, sr, si;
            bend(u, w, s.f, gr, gi, sr, si);
            vx += (gr * s.e + gi * s.o) >> 10, vy += (gr * s.o - gi * s.e) >> 10;
            v += (s.pa * si - s.pb * sr) >> 10;
          }
          int32_t b = 0;
          if (hole < 256) {
            if (count) vx = clip(vx, -20000, 20000), vy = clip(vy, -20000, 20000);
            const int32_t d = most(256, vx * vx + vy * vy), z = 31 - __builtin_clz((uint32_t)d), at = least(STEPS - 1, (z - 8) * 64 + ((d >> (z - 6)) & 63));
            b = light_[at];
            if (k2) b = (b * (1024 + (((thread_[((v * PITCH) >> 8) & 255] - 1024) * clip(DENSE - at * 2, 40, 256)) >> 8))) >> 10;
          }
          if (hole) b = (b * (256 - hole) + least(1023, wire) * hole) >> 8;
          b = least(1023, b);
          PFCanvas::setPixel(i * CELL + h, row, red_[b], green_[b], blue_[b]);
        }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace CurrentCrowding
