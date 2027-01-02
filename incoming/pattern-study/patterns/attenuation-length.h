// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Attenuation Length
// Author:  patternflow-lab
// Lineage: original, pattern round 830, sheet 832. Two stacks of leaning walls
//          come up through a thin sheet of light, burn where it cuts them and
//          carry the light down until it dies away. From memory
// Twin:    incoming/pattern-study/patterns/attenuation-length.js (the JavaScript is the source of truth)
// 
// The device's copy of Attenuation Length, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
// 
// Cost. An LED looks straight down and asks each stack for the first wall it
// meets. Nothing is stepped through. A look that is beside a wall jumps to where
// it goes in, in one product, and it takes one or two such jumps. Only every
// fourth LED of every other row looks at first. Where two of them meet the same
// side of the same wall the LEDs between are filled in, and only along an edge
// do more of them look. The colour of a depth stands in a table that is mixed
// again only while a pulse runs. An LED on the back of a cut, or on a wall that
// is about to end, looks twice. There are no divisions and no floats in the
// drawing. 10.0 KB of statics, no PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace AttenuationLength {
const char* NAME = "Attenuation Length";
const char* const KNOB_LABELS[4] = {"Bend", "Whole", "Lean", "Cross"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// How deep it is looked, 4096 to the way from one wall to the next, which is 37 LEDs, and how many colours there are on the way down.
constexpr int32_t DEEP = 4096, STEPS = DEEP >> 5;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-0.25f, 0.0f, -1.0f, 0.06f}; constexpr float SPAN[4] = {52429.0f, 32768.0f, 32768.0f, 69719.0f};
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves.
constexpr int32_t GLIDE = 136;
// The three ways a wall goes: up its face and along its edge, and the third goes through it to the next one. How much of a round goes by in an LED, 1048576 to all of it, in a step down, and how many steps down a round is.
constexpr int32_t PER[3] = {6800, 8500, 28600}, RATE[3] = {1862, 1781, 4096}, BACK[3] = {36909876, 9646899, 33554432};
// How thick a wall is, 65536 to the way to the next one, how much of its round it is tall before the gap to the one under it, and how many boards it is sawn into, as a power of two. How far above its end it begins to cool.
constexpr int32_t THICK = 4400, TALL = 56000, MANY = 3, WANE = 12000;
// How far the walls lie over with K3 down, what the lower half of the knob adds, what the upper half adds and how far they rock, 65536 to a turn. How far the second stack stands from the first, a quarter turn, how much of that K4 takes back and how far it rocks. How far both turn back and forth, how far a wall slants along its edge, and how far that rocks.
constexpr int32_t LEAN[4] = {3300, 5100, 3900, 1100}, ACROSS[3] = {16384, 14400, 1565}, TURN[3] = {3650, 1300, 600};
// How fast each of the slow swings goes, 4194304 to a round in 1024ths of a second. The last four run along the bends.
constexpr int32_t SWINGS = 10; constexpr uint32_t SLOW[SWINGS] = {60, 15, 18, 22, 28, 36, 31, 41, 47, 53};
// How hard a stack is pushed up, and what holds it back: always so much, and so much for every LED that is being cut.
constexpr int32_t PUSH = 3600000, HELD[2] = {2867, 6};
// How far down a pulse gets in 1024ths of a second, how long it is, and how long before a tap counts in full.
constexpr int32_t RUN = 8, PULSE = 800, FULL = 1229, PULSES = 8;
// The light on its way down, one list to a stack, what a pulse is, and how much of it the end of a wall, the sawn side of a board and the face give back.
struct Stop { int32_t at; uint32_t c; };
constexpr Stop INK[2][7] = {
  {{0, 0xfffaf0}, {260, 0xffdcb0}, {760, 0xff9840}, {1600, 0xb84c08}, {2600, 0x521a02}, {3500, 0x160500}, {4096, 0}},
  {{0, 0xfffaf4}, {260, 0xffc8d8}, {760, 0xe84880}, {1600, 0x8c1448}, {2600, 0x3c0620}, {3500, 0x100108}, {4096, 0}},
};
constexpr uint32_t HOT[2] = {0xffe8b0, 0xffd0e4}; constexpr int32_t SIDE[3] = {205, 230, 256};

float bendK = 0.0f, wholeK = 2.0f, leanK = 0.0f, crossK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], on_, part_;
static uint32_t seed_, swing_[SWINGS];
static int32_t way_, pos_[2][3], m_[2][3][3], along_[2][2], flat_[2], cut_[2];
static uint16_t lag_[2][32], high_[2][32];
static int32_t slid_[2][32];
static int32_t bow_[2][76];
static uint32_t tone_[2][STEPS], ink_[9][STEPS];
static int32_t age_[PULSES], loud_[PULSES], next_, calm_;
static bool stale_;  // whether the colours on the way down are to be mixed again

struct Stack { int32_t gx[3], gy[3], r[3], inv[3], at0[3], at[3], ex, run, edge; };  // how a stack runs over the panel and down
static Stack stack_[2];
static int32_t id_[196], far_[196], into_[196], many_[2];  // what is met along three rows of LEDs, and at one LED more. And how many LEDs are cut
static int32_t deep_, loose_, half_, left2_, much_, shut_, cool_, wane_, off_, thin_;  // the gap between two boards

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint64_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t swung(int32_t i) { return (int32_t)((swing_[i] >> 6) & 65535u); }
static inline uint32_t mix(uint32_t a, uint32_t b, int32_t much) {  // two colours, 256 to all of the second. Red and blue go together
  const uint32_t t = (uint32_t)much, k = 256u - t;
  return ((((a & 0xff00ffu) * k + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * k + (b & 0xff00u) * t) >> 8) & 0xff00u);
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  on_ = part_ = next_ = 0, calm_ = FULL, stale_ = true;
  for (int32_t i = 0; i < SWINGS; i++) swing_[i] = (uint32_t)deal(65536) * 64u;
  way_ = deal(65536) * 256;
  for (int32_t f = 0; f < 2; f++) for (int32_t i = 0; i < 3; i++) pos_[f][i] = deal(65536) * 8192;
  for (int32_t f = 0; f < 2; f++) for (int32_t i = 0; i < 32; i++) lag_[f][i] = (uint16_t)deal(65536);
  for (int32_t f = 0; f < 2; f++) for (int32_t i = 0; i < 32; i++) high_[f][i] = (uint16_t)deal(65536);
  for (int32_t f = 0; f < 2; f++) {
    cut_[f] = 650;
    for (int32_t n = 0, j = 1; n < STEPS; n++) {
      const int32_t t = n * 32 + 16;
      while (t >= INK[f][j].at) j++;
      const Stop a = INK[f][j - 1], b = INK[f][j];
      tone_[f][n] = mix(a.c, b.c, (t - a.at) * 256 / (b.at - a.at));
    }
  }
  for (int32_t i = 0; i < PULSES; i++) age_[i] = 8192, loud_[i] = 0;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &wholeK, &leanK, &crossK};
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
  for (int32_t i = 0; i < PULSES; i++) age_[i] = least(8192, age_[i] + t * RUN);
  if (input.btnPressed[1]) age_[next_] = 0, loud_[next_] = 256 * calm_ / FULL, next_ = (next_ + 1) & (PULSES - 1), calm_ = 0;
  calm_ = least(FULL, calm_ + t);
  for (int32_t i = 0; i < SWINGS; i++) swing_[i] += SLOW[i] * (uint32_t)t;
  way_ = (way_ + 65 * t) & 16777215;
  for (int32_t f = 0; f < 2; f++) {  // how each stack stands. m holds for every way of the three how it runs across the panel, down the panel and into it, 16384 to one
    const int32_t a = (way_ >> 8) + ((TURN[0] * sine(swung(0))) >> 14) + (f ? ACROSS[0] + ((k_[3] * (ACROSS[1] >> 2)) >> 14) + ((ACROSS[2] * sine(swung(1))) >> 14) : 0);
    const int32_t rise = most(k_[2] - 32768, 0);  // the first clicks up lay the walls over the most
    const int32_t l = LEAN[0] + ((least(k_[2], 32768) * LEAN[1]) >> 15) + ((((rise * (65535 - rise)) >> 15) * LEAN[2]) >> 15) + ((LEAN[3] * sine(swung(2 + f))) >> 14), b = TURN[1] + ((TURN[2] * sine(swung(4 + f))) >> 14);
    const int32_t ca = sine(a + 16384), sa = sine(a), c = sine(l + 16384), n = sine(l), cb = sine(b + 16384), sb = sine(b);
    const int32_t ex = f ? sa : -sa, ey = f ? -ca : ca, fx = -((n * ca) >> 14), fy = -((n * sa) >> 14);
    int32_t(&m)[3][3] = m_[f];
    along_[f][0] = ex, along_[f][1] = ey, flat_[f] = c;  // the way along an edge
    m[0][0] = (cb * fx - sb * ex) >> 14, m[0][1] = (cb * fy - sb * ey) >> 14, m[0][2] = (cb * c) >> 14;
    m[1][0] = (cb * ex + sb * fx) >> 14, m[1][1] = (cb * ey + sb * fy) >> 14, m[1][2] = (sb * c) >> 14;
    m[2][0] = (c * ca) >> 14, m[2][1] = (c * sa) >> 14, m[2][2] = n;
    const int32_t up = PUSH / (HELD[0] + HELD[1] * cut_[f]) * t;
    for (int32_t i = 0; i < 3; i++) pos_[f][i] = (pos_[f][i] - ((up * ((m[i][2] * RATE[i]) >> 14)) >> 8)) & 536870911;
  }
}

// What is met straight down from an LED: which side of which wall and how far down. It also says how much of the wall is there, 256 to all. A way down that is outside jumps straight to where it comes in again. It looks past the wall but, as far as its end. Where both stacks are cut in the same place the one that has cooled less is seen.
template <bool BUT> static void see(int32_t x, int32_t o, int32_t but) {
  int32_t hit = 8 << 16, end = deep_, there = 256, left = 0, cold = -1;
  for (int32_t f = 0; f < 2 && end; f++) {
    const Stack& s = stack_[f];
    const int32_t q = (s.run + s.ex * x) >> 1, *const bow = bow_[f] + (q >> 15);
    const int32_t a = ((s.at[2] + s.gx[2] * x) >> 4) + bow[0] + (((bow[1] - bow[0]) * ((q >> 7) & 255)) >> 8) - (32768 - (THICK >> 1)), v = a & 65535;
    int32_t t = (most(v - THICK, 0) * s.inv[2] + 32767) >> 15;
    if (t >= end) continue;
    const int32_t u0 = ((s.at[0] + s.gx[0] * x) >> 4) - (32768 - (TALL >> 1)), u1 = (s.at[1] + s.gx[1] * x) >> 4;
    int32_t plate = a >> 16, side = t ? 2 : 3, out = (v * s.inv[2]) >> 15;
    do {  // one wall after another. A way down that is beside one, or in a gap of it, moves to where the wall begins, if it is still in it there
      const int32_t b = u1 - ((s.r[1] * t) >> 8) + slid_[f][plate & 31], c = b * (1 << MANY) - half_, z = c & 65535;
      const int32_t d = (u0 - ((s.r[0] * t) >> 8) + high_[f][plate & 31]) & 65535;
      if ((z <= left2_ + 64) & (d <= TALL + 16)) {
        if (BUT && f * 32 + (plate & 31) == but) t += (((d + 65536 - TALL) * s.inv[0]) >> 14) + 1, side = 0, but = -1;
        else {
          const int32_t l = clip(((wane_ - d) * cool_) >> 8, t, DEEP - 1);
          if (!t && cold >= 0 && l >= cold) break;
          hit = ((f * 4 + side) << 16) | ((plate & 31) << 8) | ((c >> much_) & 255), left = l, there = most(((d + ((t * s.inv[0]) >> 8) - off_) * thin_) >> 12, 0), end = t;
          if (side == 3) there = least(there, (v * s.edge) >> 12);
          if (!t && !f && l) cold = l, end = 1;
          break;
        }
      } else if (z > left2_ + 64) t += (((z - left2_) * s.inv[1]) >> (12 + MANY)) + 1, side = 1;
      else {
        const int32_t to = t + (((d - TALL) * s.inv[0]) >> 14) + 1;
        if (t && to >= out && to - out < shut_ && to < end) { hit = f * 4 << 16, left = end = to, there = 256; break; }
        t = to, side = 0;
      }
      if (t >= out) plate--, out += s.inv[2] * 2, t = out - ((THICK * s.inv[2]) >> 15) + 1, side = 2;
    } while (t < end);
  }
  id_[o] = hit, far_[o] = left, into_[o] = there;
}
// Between two LEDs that meet the same side of the same wall every LED does.
static inline void fill(int32_t o, int32_t n) {
  const int32_t d = far_[o + n] - far_[o], e = into_[o + n] - into_[o], by = n >> 1;
  for (int32_t i = 1; i < n; i++) id_[o + i] = id_[o], far_[o + i] = far_[o] + ((d * i) >> by), into_[o + i] = into_[o] + ((e * i) >> by);
}
static inline uint32_t seen(int32_t o) { return ink_[id_[o] >> 16][far_[o] >> 5]; }
static void place(int32_t y) {  // goes to a row of LEDs
  for (int32_t f = 0; f < 2; f++) {
    Stack& s = stack_[f];
    for (int32_t i = 0; i < 3; i++) s.at[i] = s.at0[i] + s.gy[i] * y;
    s.run = s.ex * -32 + along_[f][0] + along_[f][1] * (2 * y - 127) + 2457600;  // 75 LEDs in is the middle of the panel
  }
}
template <bool COUNT> static void paint(int32_t y, int32_t o) {
  for (int32_t x = 0; x < W; x++, o++) {
    const int32_t hit = id_[o], f = (hit >> 18) & 1, q = into_[o];
    uint32_t c = seen(o);
    if (COUNT && ((hit >> 16) & 3) == 3) many_[f] += 2;
    if (q < 240) see<true>(x, 195, f * 32 + ((hit >> 8) & 31)), c = mix(mix(0, seen(195), least(into_[195], 256)), c, q);  // along the back of a cut, and where a wall is about to end, what is behind it shows too
    PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t over = most(k_[0] - 13107, 0), bend = ((k_[0] * 4608) >> 12) + ((((over * (52429 - over)) >> 15) * 13) >> 5) - ((over * 3) >> 4), gone = 65536 - k_[1], x0 = most(gone - 2731, 0) >> 2;  // how far the walls are bent, 65536 to the way to the next, a little sooner above where it opens, and how much of them is sawn away
  const int32_t slit = least(gone, 2731) * 5 + ((x0 * 5) >> 2) + ((((x0 * x0) >> 14) * 3) >> 2);  // how much of a board's room is gap. The first click opens one, and it opens faster again near the end
  const int32_t sawn = least(gone, 8192);  // a wall cools first and is seen through after, both while it is still wide, or crumbs of it would be left. Boards take twice as long over it
  off_ = 2048 + (sawn >> 2), thin_ = 192 - (sawn >> 7), cool_ = 64 - (sawn >> 8), wane_ = WANE + sawn;
  shut_ = (most(32768 - k_[2], 0) * 1400) >> 15, deep_ = DEEP - 256 - (gone >> 6), loose_ = gone >> 2, half_ = slit >> 1, left2_ = 65536 - slit, much_ = slit ? 16 : 16 + MANY;
  bool live = false;
  for (int32_t i = 0; i < PULSES; i++) live |= age_[i] < 8192;
  if (live || stale_) for (int32_t f = 0; f < 2; f++) for (int32_t n = 0; n < STEPS; n++) {  // what comes back from every depth, with the pulses on their way down. It stays as it was while there are none
    uint32_t c = tone_[f][n];
    int32_t lit = 0;
    for (int32_t i = 0; i < PULSES; i++) if (age_[i] < 8192) lit = most(lit, ((PULSE - mag(n * 32 + 16 - age_[i])) * loud_[i]) >> 10);
    if (lit > 0) c = mix(c, HOT[f], (least(lit, 256) * (12288 - n * 32)) >> 14);
    for (int32_t w = 0; w < 3; w++) ink_[f * 4 + w][n] = mix(0, c, 256 - (((256 - SIDE[w]) * least(n, 24) * 43) >> 10));
    ink_[f * 4 + 3][n] = c;
  }
  stale_ = live;
  for (int32_t f = 0; f < 2; f++) {
    Stack& s = stack_[f];
    for (int32_t i = 0; i < 3; i++) {
      const int32_t* const m = m_[f][i];
      s.gx[i] = (m[0] * PER[i]) >> 14, s.gy[i] = (m[1] * PER[i]) >> 14, s.r[i] = (m[2] * RATE[i]) >> 14, s.inv[i] = BACK[i] / m[2];
      s.at0[i] = (pos_[f][i] >> 4) - ((s.gx[i] * 63 + s.gy[i] * 127) >> 1);
    }
    s.ex = along_[f][0] * 2;
    for (int32_t i = 0; i < 32; i++) slid_[f][i] = (lag_[f][i] * loose_) >> 15;
    s.edge = 11184810 / ((PER[2] * flat_[f]) >> 14);  // the back of a cut goes soft over an LED and a half
    const int32_t a = swung(6 + f), c = swung(8 + f);
    for (int32_t i = 0; i < 76; i++) bow_[f][i] = (((bend >> 2) * ((27525 * sine(a + i * 980) + 10486 * sine(i * 1878 + 65536 - c)) >> 14)) >> 14) + (bend >> 2);
  }
  many_[0] = many_[1] = 0;
  for (int32_t y = 0; y <= H; y += 2) {
    const int32_t o = y & 2 ? 65 : 0;
    place(y);
    for (int32_t x = 0; x <= W; x += 4) see<false>(x, o + x, -1);
    for (int32_t x = 0; x < W; x += 4) {
      if (id_[o + x] == id_[o + x + 4]) { fill(o + x, 4); continue; }
      see<false>(x + 2, o + x + 2, -1);
      for (int32_t i = x; i < x + 4; i += 2) if (id_[o + i] == id_[o + i + 2]) fill(o + i, 2); else see<false>(i + 1, o + i + 1, -1);
    }
    if (y < H) paint<true>(y, o);
    if (!y) continue;
    place(y - 1);
    for (int32_t x = 0; x < W;) {  // the row between two. Where the two differ an edge runs, and it is halfway along
      if (id_[x] == id_[65 + x]) { id_[130 + x] = id_[x], far_[130 + x] = (far_[x] + far_[65 + x]) >> 1, into_[130 + x] = (into_[x] + into_[65 + x]) >> 1, x++; continue; }
      int32_t n = x + 1;
      while (n < W && id_[n] != id_[65 + n]) n++;
      const int32_t a = x ? id_[129 + x] : -1, b = n < W ? id_[n] : -1;
      for (const int32_t half = (x + n) >> 1; x < n; x++) {
        const int32_t want = x < half ? a : b, o = id_[x] == want ? x : 65 + x;
        if (id_[o] == want) id_[130 + x] = want, far_[130 + x] = far_[o], into_[130 + x] = into_[o];
        else see<false>(x, 130 + x, -1);
      }
    }
    paint<false>(y - 1, 130);
  }
  for (int32_t f = 0; f < 2; f++) cut_[f] += (many_[f] - cut_[f]) >> 3;
  PFCanvas::present();
}
}  // namespace AttenuationLength
