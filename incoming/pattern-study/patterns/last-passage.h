// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Last Passage
// Author:  patternflow-lab
// Lineage: original, pattern round 828, sheet 830. A string sways from side to
//          side, and an LED shows how long ago it last went over it and which
//          way. From memory
// Twin:    incoming/pattern-study/patterns/last-passage.js (the JavaScript is the source of truth)
//
// The device's copy of Last Passage, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Eight seconds of the string are kept as the six numbers it is a sum of,
// 32 times to a second. A row is followed back through them, six products of
// whole numbers to a moment, until the string has been everywhere in it. The last
// quarter of a second is looked at moment by moment, the rest every second or
// fourth one, and that halved the cost. An LED is written once. Its colour comes
// from a list of 512 ages, and how much of it the shutter lets through is the
// difference of two places in another list. There are no floats in the drawing.
// 27 KB of statics, no PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LastPassage {
const char* NAME = "Last Passage";
const char* const KNOB_LABELS[4] = {"Ripple", "Shutter", "Steps", "Pin"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// The string is a sum of so many partials. So many moments are kept, 32 to a second, and light is so many steps old, 64 to a second.
constexpr int32_t MODES = 6, PAST = 256, BINS = 512;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}; constexpr float SPAN[4] = {32768.0f, 16384.0f, 65536.0f, 69719.0f};
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves.
constexpr int32_t GLIDE = 136;
// How fast each partial sways, 2^32 to a round in a tick, and how far, 64 to an LED. The first moves all of the string alike and the second tips it.
constexpr uint32_t SWAY[MODES] = {17448304, 22817013, 46976204, 65766686, 83214991, 99321118}; constexpr int32_t FAR[MODES] = {1664, 2944, 1408, 896, 576, 448};
// How much of each partial there is with K1 down, and what K1 and its square add, 4096 to one.
constexpr int32_t BENT[MODES][3] = {{3600, 1100, -1600}, {5400, -1700, -1700}, {0, 9800, -3400}, {0, 2500, 7100}, {0, 2000, 6000}, {0, 500, 4500}};
// A pluck rings faster than the string sways. How hard each partial is pulled back and how much it loses in a tick, 4096 to one.
constexpr int32_t SPRING[MODES] = {36, 40, 150, 340, 620, 980}, DRAG[MODES] = {500, 560, 600, 660, 740, 820};
// How much of each partial there is in a bulge, 4096 to an LED, and how it is pulled out tick by tick, 256 to all of it.
constexpr int32_t PULLS = 12, BUMP[MODES] = {1230, 2370, 2050, 1500, 900, 500}, PULL[PULLS] = {5, 13, 21, 28, 32, 33, 32, 28, 24, 18, 13, 9};
// How long until it is plucked again, at least and up to so much more, how far down the string, 65536 to all of it, and by how many LEDs.
constexpr int32_t WAIT[2] = {96, 96}, ENDS[2] = {6554, 52429}, STRONG[2] = {20, 16};
// How long before a tap counts in full, and by how many LEDs it plucks.
constexpr int32_t CALM = 48, TAP = 60;
// The shutter opens anew every so often, 2048 to a second, and for so much of that K2, its square and its cube keep it shut.
constexpr int32_t PER = 896, SHUT[3] = {360, -320, 560};
// And it runs down the panel. Every row sees it so much later than the one above.
constexpr int32_t ROLL = 3;
// After a tap a light of its own stays on for so many ticks, so that what the string sweeps then is lit whole.
constexpr int32_t HELD = 16;
// How fast the light goes, and the pale edge, and the embers, 65536 to a halving. And how much there is of those.
constexpr int32_t FADE[3] = {216, 13108, 400}, EMBER = 520;
// K1 also gives it a bend to sway about, so many half waves of it from top to bottom, and so many LEDs to either side.
constexpr int32_t REST[2] = {3, 13};
// Where K3 breaks the string, how many LEDs each length of it slides to the right, and how far it leans, 64 to an LED in every row.
constexpr int32_t PARTS = 8, CUTS[PARTS + 1] = {0, 12, 30, 41, 62, 73, 92, 106, 128}, SLIDE[PARTS] = {10, -13, 14, -10, 13, -14, 11, -10}, LEAN[PARTS] = {64, -64, 64, -64, 64, -64, 64, -64};
// Where K4 holds it in the end, in LEDs to the right of the middle and down from the top, and how far up and down from there that is felt.
constexpr int32_t PINS = 3, PIN[PINS][2] = {{-30, 22}, {30, 65}, {-28, 108}}, HOLD = 22;

struct Ink { uint32_t rb, g; };  // red and blue in one number, so that two colours are mixed in two products
constexpr Ink of(uint32_t c) { return {c & 0xff00ffu, (c >> 8) & 255u}; }
constexpr Ink NIGHT = of(0x080a24);
// Where it went to the left, and where it went to the right.
constexpr Ink INK[2][5] = {{NIGHT, of(0x083664), of(0x0e96a0), of(0x82e6be), of(0xf5ffe1)}, {NIGHT, of(0x5c0c48), of(0xe02c46), of(0xff9654), of(0xfff0cd)}};

float rippleK = 0.0f, shutterK = 2.0f, stepsK = 0.0f, pinK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], on_, part_, seen_[3];
static uint32_t seed_, at_[MODES];
static int32_t far_[MODES], x_[MODES], go_[MODES], push_[MODES], pull_;
static int32_t head_, late_, beat_, next_, calm_, held_, rise_, open_;
static int32_t two_[257];
static int16_t lit_[PAST], raw_[PAST][MODES], bent_[PAST][MODES];  // the moments, and what K1 makes of them
static int16_t phi_[H][MODES];  // the partials down the panel
static int32_t pin_[H], free_[H];
static Ink ink_[2][BINS];
static uint16_t light_[PER * 2];
static Ink col_[W];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)(((uint64_t)((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t cosine(int32_t t) { return sine(t + 16384); }
static int32_t two(int32_t x) {  // 2 to the x 65536ths, 16384 to one
  const int32_t i = x >> 16, f = (x >> 8) & 255, m = two_[f] + (((two_[f + 1] - two_[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}
static inline Ink mix(Ink a, Ink b, int32_t much) {  // 256 to all of b
  const uint32_t t = (uint32_t)much, k = 256u - t;
  return {((a.rb * k + b.rb * t) >> 8) & 0xff00ffu, (a.g * k + b.g * t) >> 8};
}

static void pluck(int32_t at, int32_t size) {  // at from 0 to 65536 down the string, and size in LEDs to the right
  for (int32_t m = 0; m < MODES; m++) push_[m] = ((BUMP[m] * cosine(m * (at >> 1))) >> 14) * size;
  pull_ = PULLS;
}
static int32_t ripple() {  // K1, and it is ahead of the hand on the way up to the middle, since a nearly straight string shows a bend less
  const int32_t k = k_[0] >> 4, d = most(0, 2048 - k);
  return k + (((((k * d) >> 12) * d) >> 12) * 282 >> 6);
}
static void bend(int32_t i) {  // what K1 makes of one moment of the string
  const int32_t k1 = ripple(), sq = (k1 * k1) >> 12;
  for (int32_t m = 0; m < MODES; m++) bent_[i][m] = (int16_t)((raw_[i][m] * (BENT[m][0] + ((BENT[m][1] * k1 + BENT[m][2] * sq) >> 12))) >> 12);
}
static inline int32_t quick(int32_t k) { return (k * (8192 - k)) >> 12; }  // most in the first clicks
static void rows() {  // where along the string each row of the panel looks, what it sways about there, and how freely, 4096 to all of it. The knobs work on all of the past at once, so nothing has to wait for the string
  const int32_t k1 = quick(ripple()), k3 = k_[2] >> 4, k4 = k_[3] >> 4;
  // The lengths straighten and part first, and lean over by about as much with every click, all the way up. The pin in the middle takes hold first, and the other two go on to the end.
  const int32_t flat = quick(k3), lean = (k3 * (4096 + ((k3 * ((k3 * 4096) >> 12)) >> 12))) >> 12, far = (k4 * (1434 + ((k4 * 2662) >> 12))) >> 12;
  const int32_t firm[PINS] = {(k4 * 29) >> 5, (quick(quick(k4)) * 29) >> 5, (k4 * 29) >> 5}, drawn[PINS] = {far, quick(quick(k4)), far};
  for (int32_t y = 0, c = 0; y < H; y++) {
    if (y >= CUTS[c + 1]) c++;
    const int32_t at = y * 256 + 128, mid = (CUTS[c] + CUTS[c + 1]) * 128, to = at + (((mid - at) * flat) >> 12);
    int32_t held = 0, by = 0;
    for (int32_t i = 0; i < PINS; i++) {
      const int32_t h = 4096 - mag(to - PIN[i][1] * 256) * 16 / HOLD;
      if (h > 0) held = (h * firm[i]) >> 12, by = PIN[i][0] * drawn[i];
    }
    const int32_t rest = (((cosine(REST[0] * to) * REST[1]) >> 8) * k1) >> 12;
    free_[y] = 4096 - held;
    pin_[y] = (((by >> 6) * held + rest * free_[y]) >> 12) + ((SLIDE[c] * flat) >> 6) + (((((at - mid) * LEAN[c]) >> 8) * lean) >> 12);
    for (int32_t m = 0; m < MODES; m++) phi_[y][m] = (int16_t)(cosine(m * to) >> 2);
  }
}
static void tick() {  // the moment that is written down is the next one, and the picture is on its way there
  if (--next_ <= 0) {
    const int32_t at = ENDS[0] + deal(ENDS[1]), side = deal(2) ? 1 : -1;
    pluck(at, side * (STRONG[0] + deal(STRONG[1]))), next_ = WAIT[0] + deal(WAIT[1]);
  }
  head_ = (head_ + 1) & (PAST - 1), calm_ = least(CALM, calm_ + 1);
  const int32_t i = (head_ + 1) & (PAST - 1);
  lit_[i] = (int16_t)least(256, least(held_ * 64, (HELD + 1 - held_) * 128)), beat_ = (beat_ + 64) % PER;  // it comes on in two ticks and goes in four
  if (held_) held_--;
  for (int32_t m = 0; m < MODES; m++) {
    at_[m] += SWAY[m];
    go_[m] -= ((x_[m] * SPRING[m]) >> 12) + ((go_[m] * DRAG[m]) >> 12);
    x_[m] += go_[m] + (pull_ ? (push_[m] * PULL[PULLS - pull_]) >> 8 : 0);
    raw_[i][m] = (int16_t)(((far_[m] * sine((int32_t)(at_[m] >> 16))) >> 14) + (x_[m] >> 6));
  }
  if (pull_) pull_--;
  bend(i);
}
static void blades() {  // how much light has come through the shutter until then
  const int32_t k2 = k_[1] >> 4, shut = (k2 * (SHUT[0] + ((k2 * (SHUT[1] + ((k2 * SHUT[2]) >> 12))) >> 12))) >> 12;
  rise_ = most(1, (shut * 3) >> 3), open_ = PER - shut;  // in every round it takes so long to open, and from then on it is open until there
  const int32_t all = open_ - (rise_ >> 1);
  for (int32_t q = 0; q < PER; q++) {
    const int32_t v = q < rise_ ? q * q / (rise_ * 2) : q < open_ ? q - (rise_ >> 1) : all;
    light_[q] = (uint16_t)v, light_[q + PER] = (uint16_t)(v + all);
  }
}
static inline int32_t where(const int16_t* p, const int16_t* f, int32_t middle, int32_t free) {  // where the string was at one moment, 64 to an LED
  return middle + ((((p[0] * f[0] + p[1] * f[1] + p[2] * f[2] + p[3] * f[3] + p[4] * f[4] + p[5] * f[5]) >> 12) * free) >> 12);
}
static int32_t here(int32_t y) {  // and where it is
  const int32_t a = where(bent_[head_], phi_[y], W * 32 + pin_[y], free_[y]);
  return a + (((where(bent_[(head_ + 1) & (PAST - 1)], phi_[y], W * 32 + pin_[y], free_[y]) - a) * late_) >> 5);
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  on_ = part_ = pull_ = head_ = late_ = beat_ = held_ = rise_ = open_ = 0, seen_[0] = seen_[1] = seen_[2] = -1, next_ = 90, calm_ = CALM;
  for (int32_t i = 0, e = 16777216; i <= 256; i++) two_[i] = e >> 9, e = (int32_t)(((int64_t)e * 16822703) >> 24);  // 2 to the i 256ths
  for (int32_t i = 0; i < BINS; i++) {  // the colour of light so old
    const int32_t v = least(4095, (two(-i * FADE[1]) * 1250 + two(-i * FADE[0]) * (2846 - EMBER) + two(-i * FADE[2]) * EMBER) >> 14);
    for (int32_t d = 0; d < 2; d++) ink_[d][i] = mix(INK[d][v >> 10], INK[d][(v >> 10) + 1], (v & 1023) >> 2);
  }
  for (int32_t i = 0; i < PAST; i++) for (int32_t m = 0; m < MODES; m++) raw_[i][m] = bent_[i][m] = 0;
  for (int32_t i = 0; i < MODES; i++) at_[i] = (uint32_t)deal(65536) << 16, far_[i] = (FAR[i] * (768 + deal(512))) >> 10, x_[i] = go_[i] = push_[i] = 0;
  for (int32_t i = 0; i < PAST; i++) tick();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&rippleK, &shutterK, &stepsK, &pinK};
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
  const bool bent = k_[0] != seen_[0];
  if (bent || k_[2] != seen_[1] || k_[3] != seen_[2]) seen_[0] = k_[0], seen_[1] = k_[2], seen_[2] = k_[3], rows();
  if (input.btnPressed[1]) pluck(32768, (where(bent_[head_], phi_[H >> 1], pin_[H >> 1], free_[H >> 1]) > 0 ? -TAP : TAP) * calm_ / CALM), calm_ = 0, held_ = HELD;
  blades();
  for (late_ += t; late_ >= 32; late_ -= 32) tick();
  if (bent) for (int32_t i = 0; i < PAST; i++) bend(i);
}

// The LEDs it went over from one moment to the next, from px to x and back in time. The shutter goes by when the light fell, so the gaps stay where they are. While the string crosses an LED it may open and close. From six seconds on they fill up again, since where the string never was there is no line to cut along.
static void sweep(int32_t from, int32_t end, int32_t px, int32_t x, int32_t old, int32_t age, int32_t was, int32_t then, int32_t first) {
  const int32_t back = x < px ? 1 : 0, way = back ? px - x : x - px, per = (age - old) * 256 / way, u = back ? px - from * 64 - 32 : from * 64 + 32 - px;
  const Ink* const full = ink_[back];
  int32_t a = old * 256 + u * per;  // 256 to a 2048th of a second
  const int32_t on = back ? -64 * per : 64 * per;
  if (open_ == PER) {
    for (int32_t c = from; c < end; c++, a += on) col_[c] = full[a >> 13];
    return;
  }
  const int32_t wide = clip(per >> 2, 16, PER), one = 65536 / wide, now = (first - (wide >> 1)) * 256, more = (then - was) * 256 / way;
  int32_t glow = u * more;
  const int32_t rise = back ? -64 * more : 64 * more;
  for (int32_t c = from; c < end; c++, a += on, glow += rise) {
    const uint16_t* const l = light_ + (uint32_t)((now - a) >> 8) % (uint32_t)PER;
    const int32_t through = most(most((a >> 12) - 768, was + (glow >> 8)), ((l[wide] - l[0]) * one) >> 8);
    col_[c] = mix(NIGHT, full[a >> 13], least(256, through));
  }
}

struct Then { const int16_t* p; int32_t age, lit; };  // a moment to look at, how long ago it was, 2048 to a second, and how much light a tap gave
static Then then_[PAST];
static int32_t moments() {  // the last quarter of a second moment by moment, and then every second one, and after a second and a half every fourth, and all there are where a tap was lit
  int32_t n = 0;
  for (int32_t a = 0; a < PAST - 2;) {
    then_[n++] = {bent_[(head_ - a) & (PAST - 1)], late_ * 2 + a * 64, lit_[(head_ - a) & (PAST - 1)]};
    const int32_t every = a < 8 ? 1 : a < 48 ? 2 : 4;
    do a++;
    while (((head_ - a) & (every - 1)) && !lit_[(head_ - a) & (PAST - 1)] && !lit_[(head_ - a + 1) & (PAST - 1)]);
  }
  return n;
}

// Row by row, back through the past. Where the string is now it has been most lately, and as it is followed back it
// comes to LEDs on the left or on the right that it has not come to yet. Each of them is met once, and the first
// time it is met is the last time the string went over it. When the whole row has been met the rest of the past does
// not matter.
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t many = moments(), shine = lit_[head_] + (((lit_[(head_ + 1) & (PAST - 1)] - lit_[head_]) * late_) >> 5);  // how much light a tap gives now
  for (int32_t y = 0; y < H; y++) {
    const int16_t* const f = phi_[y];
    const int32_t middle = W * 32 + pin_[y], free = free_[y], now = here(y), own = now >> 6, part = now & 63, first = beat_ + late_ * 2 + PER * 32 - y * ROLL, q = (first - 8) % PER;  // where in its round the shutter is now
    int32_t lo = now, hi = now, px = now, old = 0, was = shine;  // it has covered all from lo to hi
    if (own >= 0 && own < W) col_[own] = mix(NIGHT, ink_[0][0], least(256, most(shine, (light_[q + 16] - light_[q]) * 16)));
    for (const Then *e = then_, *last = then_ + many; e < last; e++) {
      const int32_t x = where(e->p, f, middle, free);
      if (x < lo) {  // it came from the left
        const int32_t from = most(0, (x + 31) >> 6), end = least(W, (lo + 31) >> 6);
        if (from < end) sweep(from, end, px, x, old, e->age, was, e->lit, first);
        lo = x;
      } else if (x > hi) {
        const int32_t from = most(0, (hi + 31) >> 6), end = least(W, (x + 32) >> 6);
        if (from < end) sweep(from, end, px, x, old, e->age, was, e->lit, first);
        hi = x;
      }
      px = x, old = e->age, was = e->lit;
      if (lo <= 32 && hi >= W * 64 - 32) break;
    }
    for (int32_t c = 0, end = least(W, (lo + 31) >> 6); c < end; c++) col_[c] = ink_[1][BINS - 1];  // where it has not been for eight seconds, it is still on the side it went to
    for (int32_t c = most(0, (hi + 32) >> 6); c < W; c++) col_[c] = ink_[0][BINS - 1];
    if (own >= 0 && own < W) {  // the string stands somewhere within an LED, and that one takes some of both sides
      if (part < 32 && own > 0) col_[own] = mix(col_[own], col_[own - 1], part * 4);
      if (part >= 32 && own < W - 1) col_[own] = mix(col_[own], col_[own + 1], 256 - part * 4);
    }
    for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, y, (uint8_t)(col_[x].rb >> 16), (uint8_t)col_[x].g, (uint8_t)col_[x].rb);
  }
  PFCanvas::present();
}
}  // namespace LastPassage
