// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Transit Time
// Author:  patternflow-lab
// Lineage: original, pattern round 790, sheet 792. The tube is called a reflex
//          klystron. Its electrons go past a gap where the voltage swings, so
//          some leave faster than others, and a plate ahead turns them all
//          round. The fast ones go farther and are gone longer, and so they
//          come home together with slow ones that left after them. How long each
//          is away is its transit time, and the bunches are what makes the tube
//          ring. From memory
// Twin:    incoming/pattern-study/patterns/transit-time.js (the JavaScript is the source of truth)
//
// The device's copy of Transit Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No grain is remembered, so there is nothing to step. Some twelve
// thousand of them are on the panel at once, and working each one out took a
// frame of 43 ms. So one in eight is worked out, with where it is going, and
// the seven after it are put on the cubic from there to the next with three
// additions each. That comes to 11 ms at the slowest settings tried. Between
// two that are both off the panel nothing is done.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TransitTime {
const char* NAME = "Transit Time";
const char* const KNOB_LABELS[4] = {"Grains", "Throw", "Uneven", "Pleats"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, LEFT_ = 76, COLS = LEFT_ + W, ROWS_ = 72;  // the panel, and the columns to the left of it that lean into it
constexpr int32_t PULL = 832, LOST = 3712;  // LEDs a second a second, and the speed past which a grain does not come back. Speeds are 64 to one
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, -1.0f, -1.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t INK[2][4][3] = {{{52, 16, 176}, {104, 90, 236}, {186, 180, 250}, {250, 248, 255}}, {{104, 0, 84}, {214, 70, 150}, {250, 160, 84}, {255, 244, 206}}};  // rising and falling, from alone to crowded

float grainsK = 0.0f, throwK = 2.0f, unevenK = 0.0f, pleatsK = 0.06f;  // where the Lab opens them

static uint8_t up_[W * H + 2 * W], down_[W * H + 2 * W], glow_[64], burnt_[256], lean_[H + 1];
static uint32_t pair_[1024];
static int16_t wave_[1025], beat_[1025], odds_[256], swing_[256], at_[H], from_[ROWS_], until_[ROWS_], v_[2][COLS + 1], s_[2][COLS + 1];
static int32_t first_[COLS], past_[COLS], h_[2][COLS + 1], d_[2][COLS + 1];
static int32_t k_[4], part_, step_, way_, rest_;
static uint32_t dice_, phase_, sway_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static inline int32_t many(int32_t k) { return k < 0 ? 1024 + ((7168 * (256 + k) * (256 + k)) >> 16) : 8192; }  // grains a second in a column, 256 to one

static inline int32_t ink(const uint8_t (&c)[4][3], int32_t l, int32_t z) {  // black to alone in eight, and on to crowded in twenty-three
  const int32_t u = most(0, l - 8) * 32, j = least(2, u >> 8), g = u - (j << 8), v = c[j][z] + (((c[j + 1][z] - c[j][z]) * g) >> 8);
  return l < 8 ? (v * l) >> 3 : v;
}
static inline int32_t say(int32_t l) {
  const int32_t q = l < 9 ? l : 8 + (l - 8) * 496 / 23;
  return q * q;
}

void setup() {
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  dice_ = esp_random(), part_ = 0, step_ = 0, way_ = 1, rest_ = 0;
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    wave_[i] = (int16_t)(i & 512 ? -h : h);  // a sine, 16384 to one
  }
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t v = wave_[i];
    beat_[i] = (int16_t)clip((v * (24576 - ((v * v) >> 15))) >> 14, -16384, 16384);  // hard and soft throws last longer than the change from one to the other
  }
  beat_[1024] = beat_[0];
  for (int32_t i = 0; i < 256; i++) odds_[i] = (int16_t)(102 + (((int32_t)(mix(dice_, (uint32_t)i + 1u) & 255u) * 154) >> 8));  // no two swings of the throw are as wide
  for (int32_t a = 0; a < 32; a++) for (int32_t b = 0; b < 32; b++) {  // both ways on one LED. The more crowded one has more of the say
    const int32_t w = a + b ? say(a) * 256 / (say(a) + say(b)) : 0;
    pair_[a * 32 + b] = 0;
    for (int32_t z = 0; z < 3; z++) pair_[a * 32 + b] |= (uint32_t)((ink(INK[0], a, z) * w + ink(INK[1], b, z) * (256 - w)) >> 8) << (8 * z);
  }
  for (int32_t g = 0; g < 64; g++) glow_[g] = (uint8_t)(g < 42 ? 8 + (42 - g) * 23 / 42 : 8);  // by how far it is to the next grain, 64 to an LED. Two thirds of an LED apart they still leave holes, so only closer ones burn
  for (int32_t y = 0; y <= H; y++) lean_[y] = (uint8_t)((least(y, H - 1) * 154) >> 8);  // LEDs to the right for LEDs up
  for (int32_t y = 0; y < H; y++) at_[y] = (int16_t)((H - y) * W - LEFT_ + lean_[y]);
  for (int32_t x = 0; x < COLS; x++) {  // from where to where a column is on the panel, 1024 to an LED
    int32_t a = 0, b = H;
    while (lean_[a] + x < LEFT_) a++;
    while (lean_[b - 1] + x >= COLS) b--;
    first_[x] = a << 10, past_[x] = b << 10;
  }
  phase_ = mix(dice_, 401u), sway_ = mix(dice_, 402u);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&grainsK, &throwK, &unevenK, &pleatsK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 1024;
  const int32_t t = part_ / 15625;  // 65536 to a second
  part_ -= t * 15625, rest_ = most(0, rest_ - us);
  if (input.btnPressed[2] && !rest_) way_ = -way_, rest_ = 400000;  // pressed again sooner it does nothing, so it can not be made to flash
  phase_ += (uint32_t)(way_ * t * 41), sway_ += (uint32_t)(way_ * t * 2800);  // the throw goes from hard to soft and back in 6.2 seconds, and in 23 the slant of it goes over and back
  step_ = (step_ + way_ * t * many(k_[0])) & 0x7ffffff;
}

static inline int32_t sine(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 6;
  return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 63)) >> 6);
}
static inline int32_t slant(int32_t pleat, int32_t a) { return (pleat * sine(a)) >> 14; }  // how much later in its swing the throw is from one column to the next
static inline int32_t high(int32_t v, int32_t a) { return a <= 0 ? 0 : clip((a * (v - ((PULL * a) >> 11))) >> 16, 0, H); }  // LEDs up, for a speed and a time, 1024 to a second

template <int32_t m, bool all, bool same, bool folds> static inline void put(int32_t x, int32_t h, int32_t d, int32_t dd, int32_t ddd, int32_t half, int32_t tip, int32_t turn, int32_t sa, int32_t sd, int32_t va, int32_t vd, uint8_t* rise, uint8_t* fall, int32_t apart) {
  constexpr int32_t each = 1 << m, one = 11 + 3 * m;
  const int32_t low = first_[x] * (2 << (3 * m));
  const uint32_t span = (uint32_t)(past_[x] - first_[x]) << (3 * m + 1);
  uint8_t* const only = (sa < 0 ? fall : rise) + x;
  for (int32_t i = 0; i < each; i++, h += d, d += dd, dd += ddd) {
    if (!all && (uint32_t)(h - low) >= span) continue;
    uint8_t* to = only;
    if (!same) {
      const bool falls = sa * each + sd * i < 0;
      if (falls && va * each + vd * i > LOST * each) continue;
      to = (falls ? fall : rise) + x;
    }
    const int32_t mid = dd - (ddd >> 1), bend = folds ? (mid < 0 ? -mid : mid) >> 1 : half, from = d < 0 ? -d : d;
    const int32_t gap = clip((from - bend) >> (one - 6), 0, 255), l = burnt_[gap], y = h >> one;  // how far to the next, 64 to an LED. Where a fold is sharp it turns between two grains, and the nearer one still burns
    uint8_t& q = to[at_[y]];
    const bool alone = from > bend && from >> (one - 6) < apart;
    if (!folds || (alone && l <= 8)) {
      q = (uint8_t)(l > q ? l : q);  // of those going one way the most crowded is seen
      continue;
    }
    const int32_t up = tip + ((turn * i) >> m), thin = 786432 / (2048 + most(1024, up < 0 ? -up : up));  // the steeper a fold the thinner its light
    const uint8_t c = (uint8_t)(l > 8 ? 8 + (((l - 8) * thin) >> 8) : most(2, (l * thin) >> 8));
    q = c > q ? c : q;
    if (alone) continue;
    // Where a sheet turns, and where the grains are far apart, each is joined to
    // the one next to it.
    const int32_t e = clip(((h >> (3 * m + 1)) + up) >> 10, y - 16, y + 16), a = most(first_[x] >> 10, least(y, e + 1)), b = least(past_[x] >> 10, most(e, y + 1));
    for (int32_t z = a; z < b; z++) if (c > to[at_[z]]) to[at_[z]] = c;
  }
}
template <int32_t m> static void between(int32_t from, int32_t until, const int32_t* h1, const int32_t* h2, const int32_t* d1, const int32_t* d2, const int16_t* v1, const int16_t* v2, const int16_t* s1, const int16_t* s2, uint8_t* rise, uint8_t* fall, int32_t apart) {
  for (int32_t x = from; x < until; x++) {
    const int32_t A = h1[x], B = h2[x], lo = first_[x], hi = past_[x], a = least(A, B), b = most(A, B);
    if (b < lo - 4096 || a > hi + 4096) continue;
    const int32_t C = d1[x], D = d2[x], two = 6 * (B - A) - 2 * C - D, three = C + D - 4 * (B - A);  // a curve from the one to the other
    const int32_t h = A * (2 << (3 * m)), d = C * (1 << (2 * m)) + two * (1 << m) + three, dd = two * (2 << m) + 6 * three, ddd = 6 * three, mid = dd + (ddd * (1 << m) >> 1), half = (mid < 0 ? -mid : mid) >> 1;
    const int32_t way = ((C < 0 ? -C : C) + (D < 0 ? -D : D) + 7) >> 3;  // it does not go farther than this past the higher or the lower of the two
    const int32_t tip = h1[x + 1] - A, turn = h2[x + 1] - B - tip;  // how far up the next column has the first, and how much more the last
    const int32_t sa = s1[x], sb = s2[x], va = v1[x], vb = v2[x];
    const bool mixed = (sa ^ sb) < 0 || (sa < 0 && (va > LOST) != (vb > LOST));
    if (!mixed && sa < 0 && va > LOST) continue;
    if ((C ^ D) < 0 || most(C < 0 ? -C : C, D < 0 ? -D : D) >> (m + 5) >= apart) put<m, false, false, true>(x, h, d, dd, ddd, half, tip, turn, sa, sb - sa, va, vb - va, rise, fall, apart);
    else if (mixed) put<m, false, false, false>(x, h, d, dd, ddd, half, tip, turn, sa, sb - sa, va, vb - va, rise, fall, apart);
    else if (a - way >= lo && b + way < hi) put<m, true, true, false>(x, h, d, dd, ddd, half, tip, turn, sa, 0, 0, 0, rise, fall, apart);
    else put<m, false, true, false>(x, h, d, dd, ddd, half, tip, turn, sa, 0, 0, 0, rise, fall, apart);
  }
}

void draw() {
  const int32_t every = 16777216 / many(k_[0]), m = every > 11264 ? 0 : every > 5632 ? 1 : every > 2816 ? 2 : 3, block = every << m;  // from one grain to the next, 65536 to a second, and how many go between two that are worked out
  const int32_t now = (int32_t)(((uint32_t)((step_ & ((16777216 << m) - 1)) >> (8 + m)) * (uint32_t)block) >> 16);  // how long ago the last one was thrown that is worked out
  const int32_t hard = 1728 + ((least(k_[1], 512) * 784 + most(0, k_[1] - 512) * 560) >> 8), wide = (hard * (72 + ((k_[2] * (k_[2] < 0 ? 64 : 84)) >> 8))) >> 8;
  const int32_t more = 256 + least(0, k_[0]), burn = 65536 / (280 + ((most(0, k_[0]) * 3) >> 1));  // how much of its light a grain gives to the LED above it and the one below, and past the middle it stands for up to two and a half
  const int32_t pleat = (1669 * (256 + least(k_[3], (k_[3] * 205) >> 8))) >> 8, phase = (int32_t)(phase_ >> 8), sway = (int32_t)(sway_ >> 16);
  const int32_t apart = more * 9;  // from how far apart they are joined, 64 to an LED. At the left end that is all of them
  uint8_t* const rise = way_ < 0 ? down_ : up_, *const fall = way_ < 0 ? up_ : down_;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t g = (i * burn) >> 8;
    swing_[i] = (int16_t)((wide * odds_[i]) >> 8), burnt_[i] = g < 42 ? glow_[g] : (uint8_t)(8 - ((most(0, 8 - most(1, least(384 / g, (208 - i) >> 4))) * more) >> 8));  // the thinner they lie the dimmer, down to next to nothing where there would be holes between them
  }
  memset(up_, 0, sizeof up_), memset(down_, 0, sizeof down_);
  const int32_t fast = hard + wide, slow = hard - wide, end = 2048 * least(fast, LOST) / PULL, rows = least(ROWS_ - 2, ((end << 6) - now) / block + 2);
  for (int32_t r = 0; r < rows; r++) {  // the columns in which any thrown between two of the rows can be seen
    const int32_t a0 = (now + (r - 1) * block) >> 6, a1 = (now + r * block) >> 6, foot = least(high(slow, a0), high(slow, a1));
    from_[r + 1] = (int16_t)(LEFT_ - lean_[least(H, most(high(fast, a0), high(fast, a1)) + 2)]), until_[r + 1] = (int16_t)(foot >= H ? 0 : COLS - lean_[foot]);
  }
  from_[0] = from_[rows + 1] = COLS, until_[0] = until_[rows + 1] = 0;
  int32_t tilt = slant(pleat, sway - (((now - block) * 2800) >> 16)), young = slant(pleat, sway - (((now - 2 * block) * 2800) >> 16));
  for (int32_t r = 0; r <= rows; r++) {  // row r holds the grains thrown at one time, now - block for the first. Then the ones between it and the row before can be put in
    const int32_t old = now + (r - 1) * block, after = slant(pleat, sway - (((old + block) * 2800) >> 16)), a = least(from_[r], from_[r + 1]), b = most(until_[r], until_[r + 1]);
    int32_t *const h2 = h_[r & 1], *const d2 = d_[r & 1], *const h1 = h_[(r + 1) & 1], *const d1 = d_[(r + 1) & 1];
    int16_t *const v2 = v_[r & 1], *const s2 = s_[r & 1], *const v1 = v_[(r + 1) & 1], *const s1 = s_[(r + 1) & 1];
    const int32_t turns = (after - young) >> 1, far = block >> 6, g = old >> 6, pull = PULL * g;
    int32_t base = phase - ((old * 41) >> 8) + tilt * (a - LEFT_ + 6), goes = turns * (a - LEFT_ + 6) - ((block * 41) >> 8);
    for (int32_t x = a; x <= b; x++, base += tilt, goes += turns) {
      const int32_t p = base, w = swing_[(p >> 16) & 255], i = (p >> 6) & 1023;
      const int32_t v = hard + ((w * beat_[i]) >> 14), has = v - (pull >> 10);
      const int32_t dv = (w * (((beat_[i + 1] - beat_[i]) * goes) >> 6)) >> 14;  // how much harder the ones a row before it were thrown
      h2[x] = (g * (v - (pull >> 11))) >> 6, d2[x] = (has * far + g * dv) >> 5, v2[x] = (int16_t)v, s2[x] = (int16_t)has;  // height, 1024 to an LED, and twice how it changes in a row, the speed it was thrown with and the speed it has
    }
    young = tilt, tilt = after;
    const int32_t from = from_[r], until = until_[r];
    if (m == 3) between<3>(from, until, h1, h2, d1, d2, v1, v2, s1, s2, rise, fall, apart);
    else if (m == 2) between<2>(from, until, h1, h2, d1, d2, v1, v2, s1, s2, rise, fall, apart);
    else if (m == 1) between<1>(from, until, h1, h2, d1, d2, v1, v2, s1, s2, rise, fall, apart);
    else between<0>(from, until, h1, h2, d1, d2, v1, v2, s1, s2, rise, fall, apart);
  }
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < H; y++) {
    const uint8_t *const u = up_ + W + y * W, *const d = down_ + W + y * W;
    const int32_t g = H - 1 - y, over = lean_[g + 1] - lean_[g] - W, under = W - (g ? lean_[g] - lean_[g - 1] : 0);  // the LEDs above and below in the same column
    uint8_t a[W], b[W];
    for (int32_t x = 0; x < W; x++) a[x] = u[x + over] > u[x + under] ? u[x + over] : u[x + under];
    for (int32_t x = 0; x < W; x++) b[x] = d[x + over] > d[x + under] ? d[x + over] : d[x + under];
    if (over > -W) a[W - 1] = u[W - 1 + under], b[W - 1] = d[W - 1 + under];  // the other one is off the panel
    if (under < W) a[0] = u[over], b[0] = d[over];
    if (more < 256) {
      const uint16_t by = (uint16_t)more;
      for (int32_t x = 0; x < W; x++) a[x] = (uint8_t)((uint16_t)(a[x] * by) >> 8);
      for (int32_t x = 0; x < W; x++) b[x] = (uint8_t)((uint16_t)(b[x] * by) >> 8);
    }
    for (int32_t x = 0; x < W; x++) a[x] = a[x] > u[x] ? a[x] : u[x];
    for (int32_t x = 0; x < W; x++) b[x] = b[x] > d[x] ? b[x] : d[x];
    for (int32_t x = 0; x < W; x++) {
      const uint32_t c = pair_[a[x] * 32 + b[x]];
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace TransitTime
