// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Put Your Foot Down
// Author:  patternflow-lab
// Lineage: original, pattern round 745; two coloured lamps whose shadows part and meet were in round 733's Ring the Changes, and what is near the glass being sharp and what is far from it a blur in round 435's Frosted Pane
// Twin:    incoming/pattern-study/patterns/put-your-foot-down.js (the JavaScript is the source of truth)
//
// The device's copy of Put Your Foot Down, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 8.6 ms a frame as it opens and 10.5 with eight feet on the glass, by a PC's
// clock against Origin's. The first draft took 26. Where a picture's edges cross a row moves
// by the same step from one row to the next, so no row divides; the nearest texel is enough
// to tell most LEDs that no edge is near; and shadows are worked out on every other row,
// and along it on every second or fourth LED.
//
// Only the knobs are floats, and libm is never called. setup() takes 64 KB from
// PFMem for the four soles and their treads, draws them, and nothing is
// allocated after it. Only the sine and the edges of a picture need 64 bits.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PutYourFootDown {
const char* NAME = "Put Your Foot Down";
const char* const KNOB_LABELS[4] = {"Toes", "Feet", "Stomp", "Shoes"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 8333, TX = 64, TY = 128, OX = 32, OY = 20, PIC = TX * TY, MOST = 8;  // a tick is in microseconds, 120 a second; the picture of a sole, one texel to an LED at full size, and where its heel is in it; and feet at most
constexpr int16_t CP[4 * 39] = {  // the outlines of four left feet from heel to toe, 13 points each: how far up, where its middle is and half its width, both in 16ths
  0, 0, 0, 2, 0, 104, 7, 0, 170, 14, 0, 189, 24, -10, 176, 36, -26, 154, 46, -22, 170, 56, -5, 208, 64, 10, 224, 72, 19, 211, 79, 27, 173, 84, 33, 118, 88, 38, 0,
  18, 0, 0, 19, 0, 70, 22, 0, 130, 26, 0, 168, 32, 0, 200, 38, 0, 220, 45, 0, 232, 52, 0, 234, 58, 0, 226, 64, 0, 204, 69, 0, 160, 73, 0, 90, 75, 0, 0,
  0, 0, 0, 2, 0, 90, 7, -2, 148, 14, -4, 166, 24, -14, 150, 34, -30, 126, 44, -32, 130, 54, -20, 160, 62, -8, 194, 68, 0, 204, 74, 4, 184, 78, 0, 132, 81, -4, 0,
  0, 0, 0, 1, 0, 128, 4, 0, 192, 20, 0, 204, 30, -8, 180, 38, -14, 164, 48, -12, 178, 58, 0, 222, 68, 12, 240, 79, 18, 232, 86, 22, 196, 91, 24, 130, 93, 26, 0,
};
constexpr int16_t TOES[27] = {112, 1356, 82, 16, 1416, 54, -58, 1390, 50, -124, 1328, 46, -172, 1244, 42, 152, 1068, 102, 60, 1216, 114, -60, 1216, 114, -152, 1068, 102};  // five for the bare foot and four for the cat: across, up and how big, in 16ths
constexpr uint32_t LAMPS[8] = {0xf01e74, 0x0064d2, 0x5014f0, 0x00b43c, 0x3c9600, 0x005a78, 0x7800c8, 0x005ae6};  // two lamps to a set, and what they make together is the ground
constexpr uint32_t SHOES[12] = {  // the sole, the heel and the tread: a trainer, a cat, a bare foot and a boot
  0x141c78, 0xffb400, 0xfff4dc,
  0xffbe00, 0xffbe00, 0xf01e96,
  0x6e14dc, 0x6e14dc, 0xffdc96,
  0x008c5a, 0x5a1ea0, 0xffb4d2,
};
constexpr int32_t SIZE_[5] = {448, 346, 282, 176, 122}, HX = 14 * 256 + 100, L_ = 256;
enum { MARCH, TWIST, KICK, TAPS, LEAP, CROSS, SLIP, ROUND, SWAP, DROP };
enum { SLIDE, STEP, TAP, JUMP, FALL, HANG };
constexpr uint8_t BEATS[10] = {4, 4, 4, 4, 4, 4, 4, 4, 5, 1};
constexpr int16_t HEADS[8] = {0, 380, -380, 640, -640, 2048, 1700, -1700};

float toesK = 0.0f, feetK = 2.0f, stompK = 0.0f, shoesK = 0.06f;  // where the Lab opens them

struct Foot { int32_t x, y, a, x0, y0, a0, x1, y1, a1, t, n, lift, h0, p0, way, h, p, v, shoe; };
struct Edge { int32_t u, du, dv, lo, up; int64_t in, out, lean; };
struct Side { const uint8_t *gap, *tread; const uint32_t* shoe; int32_t still; };
struct Laid { int32_t a11, a12, a21, a22, y0, y1; Edge e[2]; };  // where a picture lies on the panel, how much of it is in use, and on which rows
static Foot foot[MOST];
static Laid laid[MOST * 3];
static uint8_t* gap = nullptr;  // for each of the four, how far a texel is from its edge, in quarters and 128 on it, less inside
static uint8_t* tread = nullptr;
static uint8_t SOFT[1025];
static uint32_t seed = 0, count_ = 0, row_[W_];
static int32_t k_[4], want[4], near_[3][W_], far_[3][W_], REC[256], WEAR[256], ACROSS[W_], OUTER[256], INNER[256], still[MOST];  // what is left of either lamp along a row; and how soft and how strong a shadow is by the height
static int32_t acc = 0, clock_ = 0, kind = 0, at_ = 0, last_ = -1, left_ = 2, turn_ = 0, veer = 0, b_ = 66, lamps = 0, was_ = 0, fade = 256, wait_ = 0, feet = 0, who = 0, xa = 0, xb = 0, U_ = 0, V_ = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static uint32_t rnd() {
  uint32_t h = ((seed + count_++) * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= (uint32_t)v) r += b;
  return (int32_t)r;
}
static int32_t half(int32_t i) { const int32_t v = i * (2048 - i); return (int32_t)(((int64_t)v * 65536) / (5242880 - v)); }  // Bhaskara's sine, Q14, half a turn in 2048
static int32_t sine(int32_t a) { a &= 4095; return a < 2048 ? half(a) : -half(a - 2048); }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t f) {
  const uint32_t t = (uint32_t)f, u = 256 - t;
  return ((((a & 0xff00ff) * u + (b & 0xff00ff) * t) >> 8) & 0xff00ff) | ((((a & 0xff00) * u + (b & 0xff00) * t) >> 8) & 0xff00);
}
static inline int32_t ease(int32_t t) { return (((t * t) >> 12) * (12288 - 2 * t)) >> 12; }  // 0 to 4096 and the same back, slow at both ends

static inline int32_t rest(int32_t v, int32_t n) { return ((v % n) + n) % n; }
static int32_t lug(int32_t style, int32_t x, int32_t y, int32_t d) {  // is there rubber here. All in 16ths, x from the middle and y from the heel, d in from the edge
  const int32_t c = x < 5 ? 5 - x : x - 5;
  const auto off = [x, y](int32_t a, int32_t b) { return root((x - a) * (x - a) + (y - b) * (y - b)); };
  if (style == 2) {  // skin: a whorl on the ball, another on the heel and a dab on every toe
    if (d < 22) return 0;
    if (y > 1296) return 1;
    return y > 700 ? rest(off(24, 1040) + 20, 72) < 32 : y < 400 ? rest(off(0, 190) + 20, 72) < 32 : 0;
  }
  if (style == 1) {  // pads
    if (off(0, 790) < 118 || off(-94, 680) < 88 || off(94, 680) < 88 || off(0, 660) < 70) return 1;
    for (int32_t k = 15; k < 27; k += 3) if (off(TOES[k], TOES[k + 1]) < TOES[k + 2] - 42) return 1;
    return 0;
  }
  if (d < 34) return 0;
  if (style == 0) {
    const int32_t r = off(8, 992);
    if (r < 146) return rest(r, 58) < 30;
    if (y > 480 && y < 700) return 0;
    return rest(y + ((mag(rest(x + 640, 144) - 72) * 230) >> 8), 84) < 42;
  }
  if (d < 104) return rest(y, 128) < 88;
  return c < 16 ? 0 : rest(y + ((c * 205) >> 8), 176) < 104;
}
static void make() {
  int32_t mid[TY], wide[TY];
  for (int32_t s = 0; s < 4; s++) {
    const int16_t* const o = CP + s * 39;
    const int32_t from = o[0], len = o[36];
    for (int32_t y = from, i = 0; y <= len; y++) {
      while (i < 11 && y > o[i * 3 + 3]) i++;
      const int16_t* const a = o + i * 3;
      const int32_t t = (y - a[0]) * 4096 / (a[3] - a[0]), e = ease(t);
      mid[y] = a[1] + (((a[4] - a[1]) * e) >> 12), wide[y] = a[2] + (((a[5] - a[2]) * (i > 1 && i < 11 ? e : t)) >> 12);
    }
    for (int32_t j = 0; j < TY; j++) for (int32_t i = 0; i < TX; i++) {
      const int32_t x = (i - OX) * 16, y = (j - OY) * 16, y1 = clip(j - OY, from, len);
      int32_t best = 1 << 30;
      for (int32_t k = y1, d = 0; d * d * 256 < best; d++, k = y1 + d) for (int32_t e = 0; e < 2; e++, k = y1 - d) if (k >= from && k <= len) for (int32_t q = -1; q < 2; q += 2) { const int32_t u = mid[k] + q * wide[k] - x, v = k * 16 - y, w = u * u + v * v; if (w < best) best = w; }  // up and down from the nearest row, until they are all further off
      int32_t r = root(best), n = 0;
      if (y1 == j - OY && mag(x - mid[y1]) <= wide[y1]) r = -r;
      if (s == 1 || s == 2) for (int32_t k = s > 1 ? 0 : 15, to = k + (s > 1 ? 15 : 12); k < to; k += 3) r = least(r, root((x - TOES[k]) * (x - TOES[k]) + (y - TOES[k + 1]) * (y - TOES[k + 1])) - TOES[k + 2]);
      gap[s * PIC + j * TX + i] = (uint8_t)clip(128 + (r >> 2), 0, 255);
      if (r <= 0) for (int32_t a = 0; a < 9; a++) n += lug(s, x + ((a % 3) - 1) * 5, y + (a / 3 - 1) * 5, -r);
      tread[s * PIC + j * TX + i] = (uint8_t)(n * 255 / 9);
    }
  }
  for (int32_t i = 0; i <= 1024; i++) SOFT[i] = (uint8_t)least(255, ease(i * 4) >> 4);
}

static inline int32_t many() { return k_[1] < 180 ? 1 : k_[1] < 660 ? 2 : k_[1] < 900 ? 4 : 8; }
static inline int32_t home(int32_t f) { return f ? HX : -HX; }
static void relamp() { was_ = lamps, lamps = (lamps + 1) & 3, fade = 0; }
static inline int32_t pairs() { return feet < 2 ? 1 : feet >> 1; }
static inline int32_t which(int32_t d, int32_t f) { return d * 2 + (feet < 2 ? f * 8 : f ^ (d & 1)); }  // dancer d's foot f, 0 the left and 1 the right. Every other dancer uses the other foot, and one that stands alone sits out the beats of the one it has not got
static void go(int32_t f, int32_t x, int32_t y, int32_t a, int32_t lift, int32_t n, int32_t way) {  // send it to a place beside the dancer, x to the right and y ahead, in n ticks. Only the foot that is sent moves: the other one stands where it was put down
  const int32_t c = sine(turn_ + 1024), e = sine(turn_);
  for (int32_t d = 0; d < pairs(); d++) {
    const int32_t i = which(d, f), m = d & 1 ? -1 : 1, u = feet < 2 ? x / 5 : x * m;
    if (i >= feet) continue;
    Foot& s = foot[i];
    s.x0 = s.x, s.y0 = s.y, s.a0 = s.a, s.x1 = (u * c + y * e) >> 14, s.y1 = (y * c - u * e) >> 14, s.a1 = turn_ + a * m, s.t = -d * 4, s.h0 = s.h, s.p0 = s.p, s.n = n, s.lift = lift, s.way = way;
  }
}
static void put(int32_t f) {  // stand it out of sight behind where the dancer will come from
  const int32_t c = sine(turn_ + 1024), e = sine(turn_), y = -100 * 256;
  for (int32_t d = 0; d < pairs(); d++) {
    const int32_t i = which(d, f), u = home(f) * (d & 1 ? -1 : 1);
    if (i < feet) foot[i].x = (u * c + y * e) >> 14, foot[i].y = (y * c - u * e) >> 14, foot[i].a = turn_, foot[i].shoe = who + d;
  }
}
static int32_t reach() { return 20 - ((mag(sine(turn_)) * 6) >> 14); }  // the first step off stays in sight. The panel is half as wide as it is tall
static void beat() {  // one beat of a dance
  const int32_t i = at_, f = i & 1, B = b_, bend = mag(k_[0]), g = f ? 1 : -1;
  switch (kind) {
    case MARCH: turn_ += veer, go(f, home(f), 0, 0, 256, B - 3, STEP); break;  // on the spot, turning
    case TWIST: go(f, home(f), 0, i < 2 ? g * 420 : 0, 0, B - 6, SLIDE); break;  // toes out over the glass, one and then the other, and in again
    case KICK: go(f, home(f) + (i < 2 ? g * 2600 : 0), 0, i < 2 ? g * (320 - ((bend * 240) >> 8)) : 0, 220, B - 3, STEP); break;  // toes out, one and then the other, and in again
    case TAPS: go(i >> 1, home(i >> 1), 0, 0, 0, B - 4, TAP); break;
    case LEAP: if (i == 1) { turn_ += veer; for (int32_t q = 0; q < 2; q++) go(q, home(q), 0, 0, 290, B * 9 / 4, JUMP); } break;
    case CROSS: go(f, i < 2 ? -(home(f) / 3) : home(f), i < 2 ? (f ? -20 : 18) * L_ : 0, i < 2 ? 200 : 0, 256, B - 3, STEP); break;  // one across the other and back
    case SLIP: if (i > 1) go(f, home(f), 0, 0, 230, B - 3, STEP); else for (int32_t q = 0; q < 2; q++) go(q, home(q), (q == f ? 14 : -14) * L_, 0, 0, B - 6, SLIDE); break;  // the splits, one way and the other
    case ROUND: if (!i) go(1, home(1), 0, 0, 300, B * 4 - 6, HANG), go(0, 0, 0, 0, 0, B - 20, SLIDE); else if (i == 1) go(0, 0, 0, 4096, 0, B * 2, SLIDE); else if (i == 3) go(0, home(0), 0, 4096, 0, B - 8, SLIDE); break;  // round on one
    case SWAP:  // off over the edge, and before the last foot is gone somebody else is stepping on
      if (i < 2) go(f, home(f), (reach() + i * 80) * L_, 0, 280, B - 2, STEP);
      else if (i == 2) {
        go(0, home(0), 200 * L_, 0, 280, B - 2, STEP);
        turn_ = HEADS[rnd() & 7], who++, relamp(), put(1), go(1, home(1), -reach() * L_, 0, 200, B - 22, STEP);
      } else { if (i == 3) put(0); go(f ^ 1, home(f ^ 1), 0, 0, 280, B - 2, STEP); }
      break;
    default: break;
  }
}
static void pick() {  // what comes next: two dances, or three, and then they walk off
  const int32_t was = kind, r = (int32_t)rnd();
  for (Foot& s : foot) if (s.a - turn_ > 2048) s.a -= 4096;
  int32_t k = was;
  if (left_-- <= 0) k = feet > 2 ? LEAP : SWAP, left_ = 2 + (r & 1);
  else if (was == DROP) k = MARCH;
  else while (k == was || k == last_ || (was == SWAP && k > 3 && k != CROSS)) k = (int32_t)(rnd() & 7);
  last_ = was, kind = k, at_ = 0;
  int32_t d = (HEADS[(r >> 2) & 7] - turn_) & 4095;  // where they face next: mostly up the panel or down it, or across a corner
  if (d > 2048) d -= 4096;
  veer = k == LEAP ? (r & 2 ? 2048 : -2048) : d >> 2;
}
static void enter() {  // they come down out of nowhere, the left foot first
  feet = many(), kind = DROP, at_ = 0, clock_ = 0, left_ = 2, turn_ = 0;
  for (int32_t f = 0; f < 2; f++) {
    put(f);
    for (int32_t d = 0; d < pairs(); d++) {
      const int32_t i = which(d, f);
      if (i < feet) foot[i].x = feet < 2 ? home(f) / 5 : home(f) * (d & 1 ? -1 : 1), foot[i].y = 0, foot[i].h = 1500, foot[i].p = 0;
    }
  }
  go(0, home(0), 0, 0, 170, 40, FALL), go(1, home(1), 0, 0, 560, 72, FALL);
}
static void move(Foot& s, int32_t i, int32_t high) {
  const int32_t t = ++s.t, n = s.n, way = s.way;
  if (t <= 0) return;
  const int32_t u = t * 4096 / n, w = 4096 - u, e = way == SLIDE ? ease(u) : way == HANG ? 0 : ease(clip(((u - 600) * 5) >> 2, 0, 4096));
  s.a = s.a0 + (((s.a1 - s.a0) * e) >> 12);
  if (way == JUMP) {  // round the middle, not across it
    const int32_t hx = (i & 1 ? 1 : -1) * (feet < 2 ? HX / 5 : HX);
    const int32_t rx = s.x0 - ((hx * sine(s.a0 + 1024)) >> 14), ry = s.y0 + ((hx * sine(s.a0)) >> 14);
    s.x = ((rx * (4096 - e)) >> 12) + ((hx * sine(s.a + 1024)) >> 14), s.y = ((ry * (4096 - e)) >> 12) - ((hx * sine(s.a)) >> 14);
  } else s.x = s.x0 + (((s.x1 - s.x0) * e) >> 12), s.y = s.y0 + (((s.y1 - s.y0) * e) >> 12);
  if (way == SLIDE) s.h = s.p = 0;
  else if (way == TAP) s.h = 0, s.p = (((sine(u >> 1) * 120) >> 14) * least(high, 340)) >> 8;
  else {
    const int32_t m = way == FALL ? 0 : way == HANG ? 700 : 2048;
    const bool up = u < m;
    const int32_t q = up ? 4096 - u * 4096 / m : (u - m) * 4096 / (4096 - m), fall = 4096 - clip(w * 5, 0, 4096), z = way == HANG && !up ? 4096 - ((fall * fall) >> 12) : 4096 - ((q * q) >> 12);
    s.h = (((s.lift * z) >> 12) * (way == JUMP ? most_(high, 150) : high)) >> 8;  // a leap is a leap
    s.p = way == STEP ? ((((up ? -170 : 170) * sine(q >> 1)) >> 14) * high) >> 8 : 0;  // off the toe and on to the heel
  }
  const int32_t q0 = 4096 - clip(u * 3, 0, 4096);  // sent off before it was down, it comes on from where it is
  s.h = most_(s.h, (s.h0 * q0) >> 12), s.p += (s.p0 * q0) >> 12;
  if (t == n) { s.h = s.p = 0; if (way == JUMP && !i) relamp(); }
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  if (many() != feet) enter();
  if (++clock_ >= b_) {
    clock_ = 0, b_ = 66 + (kind == SWAP ? 6 : 0) + (k_[2] > 0 ? (k_[2] * 26) >> 8 : 0) + (feet < 2 ? 14 : feet > 2 ? 12 : 0);  // a high step takes longer, and so does a big foot
    if (++at_ >= BEATS[kind]) pick();
    beat();
  }
  if (wait_ < 999) wait_++;
  if (fade < 256) fade += 8;
  const int32_t high = k_[2] < 0 ? 256 + ((k_[2] * 236) >> 8) : 256 + ((k_[2] * 330) >> 8);
  for (int32_t i = 0; i < feet; i++) {
    Foot& s = foot[i];
    const int32_t px = s.x, py = s.y, pa = s.a;
    if (s.t < s.n) move(s, i, high);
    const int32_t v = most_(mag(s.x - px), mag(s.y - py)) + mag(s.a - pa) * 15;  // how fast it goes over the glass, 16ths of a 256th of an LED a tick
    s.v += (v * 16 - s.v) >> 3;
  }
}

void setup() {
  if (!gap) gap = (uint8_t*)PFMem::alloc(PIC * 4);
  if (!tread) tread = (uint8_t*)PFMem::alloc(PIC * 4);
  if (!gap || !tread) return;
  make();
  for (Foot& s : foot) s = Foot{};
  first = true, count_ = 0;
  acc = clock_ = kind = at_ = turn_ = veer = lamps = was_ = wait_ = feet = who = 0;
  last_ = -1, left_ = 2, b_ = 66, fade = 256;
}

void update(float dt, const InputFrame& input) {
  if (!gap || !tread) return;
  float* const knob[4] = {&toesK, &feetK, &stompK, &shoesK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    enter();
  }
  if (input.btnPressed[0] && wait_ > 200) { wait_ = 0, last_ = kind, kind = LEAP, at_ = 1, clock_ = 0, left_ = most_(1, left_), veer = rnd() & 1 ? 2048 : -2048; beat(); }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static Edge edges(int32_t u, int32_t du, int32_t dv, int32_t lo, int32_t up) {  // across the picture, or along it: which LEDs of a row are between lo and up. Both ends move by the same step from row to row, 65536ths of an LED
  const int32_t by = du ? du : 1;
  const int64_t one = (int64_t)(lo - u) * 65536 / by, two = (int64_t)(up - u) * 65536 / by;
  return Edge{u, du, dv, lo, up, one < two ? one : two, one < two ? two : one, (int64_t)-dv * 65536 / by};
}
static bool begin(const Laid& l, int32_t y) {
  int64_t in = 0, out = (int64_t)(W_ - 1) << 16;
  for (const Edge& e : l.e) {
    if (e.du > -64 && e.du < 64) { const int32_t u = e.u + e.dv * y + e.du * 32; if (u < e.lo || u >= e.up) return false; continue; }  // it runs along the row
    const int64_t by = e.lean * y, a = e.in + by, b = e.out + by;
    if (a > in) in = a;
    if (b < out) out = b;
  }
  if (in > out) return false;
  xa = (int32_t)((in + 65535) >> 16), xb = (int32_t)(out >> 16);
  U_ = l.e[0].u + l.a12 * y + l.a11 * xa, V_ = l.e[1].u + l.a22 * y + l.a21 * xa;
  return xa <= xb;
}
static inline int32_t look(const uint8_t* p, int32_t fu, int32_t fv) {  // 256ths
  const int32_t a = p[0] * 256 + (p[1] - p[0]) * fu, b = p[TX] * 256 + (p[TX + 1] - p[TX]) * fu;
  return (a * 256 + (b - a) * fv) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!gap || !tread || !feet) { PFCanvas::present(); return; }
  const int32_t k1 = k_[0], bend = mag(k1), kk = k_[1], ki = least(3, kk >> 8), n = feet, toes = (k1 * 290) >> 8;
  const int32_t size = ((SIZE_[ki] + (((SIZE_[ki + 1] - SIZE_[ki]) * (kk - ki * 256)) >> 8)) * (256 - ((bend * 44) >> 8))) >> 8, aa = 180 * 256 / size;  // 256ths of an LED to a texel; and half an LED's worth of edge, in 256ths of a texel
  const uint32_t A = blend(LAMPS[was_ * 2], LAMPS[lamps * 2], fade), B = blend(LAMPS[was_ * 2 + 1], LAMPS[lamps * 2 + 1], fade);
  const uint32_t A2 = (A & 0xff0000) | ((A >> 8) & 255), B2 = (B & 0xff0000) | ((B >> 8) & 255);
  const int32_t kt = k_[3] <= 15 ? 0 : ((k_[3] - 15) * 51) >> 4, set = least(3, kt >> 8), cut = OY + (set > 2 ? 0 : ((kt & 255) * 104) >> 8);  // the next pair comes on from the heel up
  int32_t order[MOST];
  for (int32_t i = 0; i < n; i++) {
    const Foot& s = foot[i];
    const int32_t d = i >> 1, p = s.p, pivot = p > 0 ? OY + 10 : OY + 66, face = n > 2 && !(d & 1) ? 2048 : 0, m = i & 1 ? 1 : -1, cb = face ? -16384 : 16384, c = sine(s.a + 1024), e = sine(s.a);  // it turns on its heel or on its toe
    still[i] = 256 - clip(((s.v >> 4) - 16) * 3, 0, 226);  // a tread that goes by is a blur
    const int32_t wide = n > 1 ? m * ((mag(sine(toes)) * 26) >> 6) : 0;  // toes in or out need room
    const int32_t px = s.x + ((wide * c) >> 14), py = s.y - ((wide * e) >> 14), ang = s.a + m * toes + face, ca = sine(ang + 1024), sa = sine(ang);
    const int32_t mx = n > 4 ? (d < 2 ? 16 : 48) : 32, my = n > 2 ? (d & 1 ? 96 : 32) : 64;
    const int32_t X = mx * 256 + ((((px * cb) >> 14) * size) >> 8), Y = my * 256 + (((-(py * cb) >> 14) * size) >> 8);
    const int32_t ux = (-m * ca * size) >> 10, uy = (-m * sa * size) >> 10, vx = (sa * size) >> 10, vy = (-ca * size) >> 10;  // LEDs to a texel, Q12
    for (int32_t q = 0; q < 3; q++) {  // the sole, and the shadow each lamp throws of it. A leaning sole's shadow is only sheared, so all three are straight lines through the same picture
      Laid& l = laid[i * 3 + q];
      if (q && !s.h && !p) { l.y1 = -1; continue; }  // it stands on its shadow
      const int32_t ox = q ? (q > 1 ? 17 : -17) * size : 0, oy = q ? 8 * size : 0;  // LEDs a height of one moves the shadow, 256ths
      const int32_t grow = q ? 256 + ((least(1400, s.h) * 40) >> 8) : 256, lx = (ox * p) >> 10, ly = (oy * p) >> 10;
      const int32_t fux = (ux * grow) >> 8, fuy = (uy * grow) >> 8, fvx = ((vx * grow) >> 8) + lx, fvy = ((vy * grow) >> 8) + ly;
      const int32_t det = ((fux * fvy) >> 12) - ((fvx * fuy) >> 12), base = s.h - ((p * pivot) >> 6);
      l.a11 = fvy * 4096 / det, l.a12 = -fvx * 4096 / det, l.a21 = -fuy * 4096 / det, l.a22 = fux * 4096 / det;
      // texel (OX, OY + 44) sits at the middle of the foot, and the shear counts from texel row 0
      const int32_t cx = X + ((ox * base) >> 8) + (q ? (lx * (OY + 44)) >> 4 : 0), cy = Y + ((oy * base) >> 8) + (q ? (ly * (OY + 44)) >> 4 : 0);
      const int32_t room = least(13, 1 + ((aa + least(q ? 54 : 16, (s.h + mag(p)) >> 3) * 56) >> 8)) * 4096;  // how far past its outline there is anything to see
      const int32_t mid = cy + ((fvy * 40) >> 8), half_ = (mag(fuy) >> 4) * (16 + (room >> 12)) + (mag(fvy) >> 4) * (48 + (room >> 12));  // the box of it that is in use is 16 texels either way of the middle and 48 either way of row 66.5
      l.y0 = ((mid - half_) >> 8) - 1, l.y1 = (q || base <= 130 || s.h <= 130) ? ((mid + half_) >> 8) + 1 : -1;
      const int32_t ex = 128 - cx, ey = 128 - cy;
      l.e[0] = edges(((l.a11 * ex + l.a12 * ey) >> 8) + OX * 4096, l.a11, l.a12, 16 * 4096 - room, 48 * 4096 + room);
      l.e[1] = edges(((l.a21 * ex + l.a22 * ey) >> 8) + (OY + 44) * 4096, l.a21, l.a22, 19 * 4096 - room, 113 * 4096 + room);
    }
    int32_t j = i;  // the highest first
    for (; j && foot[order[j - 1]].h + mag(foot[order[j - 1]].p) < s.h + mag(p); j--) order[j] = order[j - 1];
    order[j] = i;
  }
  for (int32_t x = 0; x < W_; x++) ACROSS[x] = (x - 4) * (x - 4) * 2;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t soft = aa + least(i, 54) * 56;
    REC[i] = i > 54 ? REC[54] : (1 << 22) / soft, WEAR[i] = 256 - least(160, i * 2), OUTER[i] = 136 + (soft >> 6), INNER[i] = 120 - (soft >> 6);
  }  // by the 32nd of a full height
  const auto shade = [&](int32_t y, int32_t* __restrict near, int32_t* __restrict far) {  // what every shadow leaves of the two lamps along a row
    const int32_t da = (y - 26) * (y - 26), db = (y - 50) * (y - 50);
    for (int32_t x = 0; x < W_; x++) near[x] = 256 - ((da + ACROSS[x]) >> 7), far[x] = 256 - ((db + ACROSS[W_ - 1 - x]) >> 7);
    for (int32_t i = 0; i < n; i++) for (int32_t q = 1; q < 3; q++) {
      const Laid& l = laid[i * 3 + q];
      if (y < l.y0 || y > l.y1 || !begin(l, y)) continue;
      const Foot& s = foot[i];
      const int32_t p = s.p, heel = p > 0 ? OY + 10 : OY + 66, h = s.h, end = xb, by = (180 * 256 + 56 * least(54, (h - mag(p)) >> 3) * size) >> 16 < 4 ? 2 : 4, a11 = l.a11 * by, a21 = l.a21 * by;  // every other LED, or every fourth where the edge is wide, and in between by how far it has got
      const uint8_t* const lo = gap + ((set + 1 + s.shoe) & 3) * PIC;
      const uint8_t* const hi = gap + ((set + s.shoe) & 3) * PIC;
      int32_t* const on = q > 1 ? far : near;
      const auto left = [&](int32_t U, int32_t V) {  // how much of the lamp gets by
        const int32_t v = V >> 12, z = least(255, most_(0, h + (((v - heel) * p) >> 6)) >> 3);
        const uint8_t* const pic = v < cut ? lo : hi;
        const int32_t at = v * TX + (U >> 12), close = pic[at];
        if (close > OUTER[z]) return (int32_t)256;  // the nearest texel is enough to tell that all of the light gets by, or as little as can
        if (close < INNER[z]) return 256 - ((255 * WEAR[z]) >> 8);
        const int32_t g = look(pic + at, (U >> 4) & 255, (V >> 4) & 255) - 32768;
        return 256 - ((SOFT[clip(512 - ((g * REC[z]) >> 15), 0, 1024)] * WEAR[z]) >> 8);
      };
      int32_t U = U_, V = V_, was = left(U, V);
      on[xa] = (on[xa] * was) >> 8;
      int32_t x = xa + by;
      for (; x <= end; x += by) {
        const int32_t now = left(U += a11, V += a21);
        if (by > 2) on[x - 3] = (on[x - 3] * ((was * 3 + now) >> 2)) >> 8, on[x - 2] = (on[x - 2] * ((was + now) >> 1)) >> 8, on[x - 1] = (on[x - 1] * ((was + now * 3) >> 2)) >> 8;
        else on[x - 1] = (on[x - 1] * ((was + now) >> 1)) >> 8;
        on[x] = (on[x] * now) >> 8, was = now;
      }
      for (x -= by - 1; x <= end; x++) on[x] = (on[x] * left(U += l.a11, V += l.a21)) >> 8;
    }
  };
  int32_t *n0 = near_[0], *n1 = near_[1], *f0 = far_[0], *f1 = far_[1];
  shade(0, n0, f0);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t *l0 = n0, *l1 = f0;
    if (y & 1) {  // every other row is halfway between the two beside it
      shade(y + 1, n1, f1), l0 = near_[2], l1 = far_[2];
      for (int32_t x = 0; x < W_; x++) near_[2][x] = (near_[0][x] + near_[1][x]) >> 1, far_[2][x] = (far_[0][x] + far_[1][x]) >> 1;
    } else if (y) { int32_t* const n = n0; n0 = n1, n1 = n; int32_t* const f = f0; f0 = f1, f1 = f, l0 = n0, l1 = f0; }
    for (int32_t x = 0; x < W_; x++) {
      const uint32_t a = (uint32_t)l0[x], b = (uint32_t)l1[x], u = 40 + (((A & 255) * a + (B & 255) * b) >> 8);
      const uint32_t both = A2 * a + B2 * b;  // red and green at once: no two lamps come to more than 245 of either
      row_[x] = 0xa0400 + ((both >> 8) & 0xff0000) + (both & 0xff00) + (u > 255 ? 255 : u);
    }
    for (int32_t o = 0; o < n; o++) {
      const int32_t i = order[o];
      const Laid& l = laid[i * 3];
      if (y < l.y0 || y > l.y1 || !begin(l, y)) continue;
      const Foot& s = foot[i];
      const int32_t p = s.p, heel = p > 0 ? OY + 10 : OY + 66, a11 = l.a11, a21 = l.a21, h = s.h, end = xb;
      Side side[2];  // what is there now, and what comes on
      for (int32_t b = 0; b < 2; b++) {
        const int32_t st = (set + b + s.shoe) & 3;
        side[b] = Side{gap + st * PIC, tread + st * PIC, SHOES + st * 3, st == 1 ? 130 + ((still[i] * 126) >> 8) : still[i]};
      }
      int32_t z = h, dim = 256 - least(256, z * 3), rec = REC[z >> 3 & 255], thin = least(256, 300 - z * 2);
      for (int32_t x = xa, U = U_, V = V_; x <= end; x++, U += a11, V += a21) {
        const int32_t v = V >> 12;
        if (p) {
          z = most_(0, h + (((v - heel) * p) >> 6));
          if (z > 134) continue;
          dim = 256 - least(256, z * 3), rec = REC[z >> 3], thin = least(256, 300 - z * 2);
        }
        const Side& d = side[v < cut];
        const int32_t at = v * TX + (U >> 12), fu = (U >> 4) & 255, fv = (V >> 4) & 255, close = z < 16 ? d.gap[at] : 128;
        if (close > 141) continue;  // well off it, and there is no edge to work out; nor well inside
        int32_t much = 256, on = thin;
        if (close >= 115) {
          const int32_t g = look(d.gap + at, fu, fv) - 32768, f = 512 - ((g * rec) >> 15);
          if (f <= 0) continue;
          much = 256 - ((clip(256 + (g >> 3), 0, 256) * 5) >> 3), on = (SOFT[least(f, 1024)] * thin) >> 8;
        } else on = (SOFT[1024] * thin) >> 8;
        const int32_t c = (dim * d.still) >> 8, w = (24 * (256 - c) + (look(d.tread + at, fu, fv) >> 8) * c) >> 8;
        const uint32_t base = d.shoe[v < OY + 30], top = d.shoe[2], k = (uint32_t)w, r = (uint32_t)(much * (256 - w)) >> 8;
        const uint32_t col = ((((base & 0xff00ff) * r + (top & 0xff00ff) * k) >> 8) & 0xff00ff) | ((((base & 0xff00) * r + (top & 0xff00) * k) >> 8) & 0xff00);
        row_[x] = on > 254 ? col : blend(row_[x], col, on);
      }
    }
    for (int32_t x = 0; x < W_; x++) PFCanvas::setPixel(x, y, (uint8_t)(row_[x] >> 16), (uint8_t)(row_[x] >> 8), (uint8_t)row_[x]);
  }
  PFCanvas::present();
}
}  // namespace PutYourFootDown
