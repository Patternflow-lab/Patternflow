// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Recto Verso
// Author:  patternflow-lab
// Lineage: original, pattern round 786, sheet 788. R. Bunsen held a sheet with a spot of grease between two lamps (1843). The spot is dark on the bright side of the paper and bright on the dark side. From memory
// Twin:    incoming/pattern-study/patterns/recto-verso.js (the JavaScript is the source of truth)
//
// The device's copy of Recto Verso, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The bands are worked out when a knob from 2 to 4 moves, when a new
// sheet is hung and when the first plate turns round off the panel. That is a
// ruler of 1664 marks and three divisions for every fourth LED. In every other
// frame an LED takes a look at which band it is in and one comparison for each
// kind of plate. It divides only where an edge runs through it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RectoVerso {
const char* NAME = "Recto Verso";
const char* const KNOB_LABELS[4] = {"Plates", "Cut", "Side", "Fold"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, ALL = W_ * H_, REACH = 1664, FROM = 800;  // the panel, how long the ruler is that the cuts are marked on, eight marks to an LED, and where on it the middle of the panel lies
constexpr int32_t PACE[5][2] = {{252921, -198233}, {615214, 499006}, {477000, 225577}, {198234, 293934}, {389636, 485336}};  // how far each plate gets round in a millisecond, 4294967296 to a turn: the line it cuts the sheet along, how it leans, where it is, and how much of it is in front
constexpr int32_t FULL = 22400, HALVED = 640, WIDE[2] = {352, 736};  // how high a plate is, 256 to an LED, how often knob 1 halves the first, 256 to once, and how far the second wanders from the middle, sixteen to an LED
constexpr uint8_t FRONT[3][3] = {{0, 0, 0}, {84, 94, 110}, {255, 255, 250}};
constexpr uint8_t BACK[3][3] = {{0, 0, 0}, {196, 6, 112}, {255, 104, 190}};  // the color of the paper and of an opening in the light of no plate, of one and of two
constexpr int32_t LOW_[4] = {0, 0, -256, 15}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, -1.0f, 0.06f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them

float platesK = 0.0f, cutK = 2.0f, sideK = 0.0f, foldK = 0.06f;  // where the Lab opens them

static int16_t sin_[1025];
static uint8_t ink_[2][257][3];
static uint8_t* cell_ = nullptr;  // how much of every LED is open, sevenths of it, three bits for either cut
static uint8_t hard_[REACH + 8], soft_[REACH];
static int32_t k_[4], part_, stale_;
static uint32_t way_[5][2], seed_[2];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static inline int32_t wave(int32_t a) {  // 16384 to one, 65536 to a turn
  const int32_t j = (a & 65535) >> 6;
  return sin_[j] + (((sin_[j + 1] - sin_[j]) * (a & 63)) >> 6);
}

void setup() {
  if (!cell_) cell_ = (uint8_t*)PFMem::alloc(ALL);
  if (cell_) memset(cell_, 0, ALL);
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15, part_ = 0, stale_ = 3;
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14;
    sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[1024 - i] = (int16_t)-v;
  }
  for (int32_t side = 0; side < 2; side++) {
    const uint8_t(*const list)[3] = side ? BACK : FRONT;
    for (int32_t i = 0; i <= 256; i++)
      for (int32_t z = 0, j = i >> 7 ? 1 : 0; z < 3; z++) ink_[side][i][z] = (uint8_t)(list[j][z] + (((list[j + 1][z] - list[j][z]) * (i - j * 128)) >> 7));
  }
  const uint32_t dice = esp_random();
  for (uint32_t i = 0; i < 10; i++) way_[i >> 1][i & 1] = mix(dice, i + 1);
  for (int32_t i = 0; i < 2; i++) way_[1][i] = (way_[1][i] & 2147483648u) + 805306368u + (way_[1][i] & 536870911u);  // both plates begin well over to one side, so there is light at once
  seed_[0] = mix(dice, 20), seed_[1] = mix(dice, 21);
}

static void fresh(uint32_t e) { seed_[e] = mix(seed_[e], 77), stale_ |= 1 << e; }

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&platesK, &cutK, &sideK, &foldK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t v = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (v != k_[i]) {
      k_[i] = v;
      if (i) stale_ = 3;
    }
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  const uint32_t was = (way_[2][0] + 1073741824u) >> 31;
  for (int32_t j = 0; j < 5; j++)
    for (int32_t i = 0; i < 2; i++) way_[j][i] += (uint32_t)ms * (uint32_t)PACE[j][i];
  if ((way_[2][0] + 1073741824u) >> 31 != was) fresh(was);  // out there it turns round, and the side it hides gets a new cut
  if (input.btnPressed[1]) fresh(0), fresh(1);
}

static int32_t from_, to_, side_;

static inline void paint(int32_t v, int32_t a, int32_t b) {
  if (b > a) memset(hard_ + a, v, b - a);
}
static void lay() {  // knob 3 takes the bands of one side away from both their edges
  if (side_ < 0) return;
  const int32_t less = least(256, (most(0, side_ ? -k_[2] : k_[2]) * 226) >> 8), in = ((to_ - from_) * less) >> 9, a = clip(from_, 0, REACH + 8), b = clip(to_, 0, REACH + 8), c = clip(from_ + in, a, b), d = less < 256 ? clip(to_ - in, c, b) : c;
  paint(1 - side_, a, c), paint(side_, c, d), paint(1 - side_, d, b);
}
static void split(int32_t a, int32_t b, int32_t q, int32_t level, uint32_t h) {
  const int32_t grown = clip((k_[1] >> 1) - level * 256, 0, 256), span = b - a;
  if (!grown || span < 64) {
    if (q == side_) to_ = b;
    else lay(), from_ = a, to_ = b, side_ = q;
    return;
  }
  const int32_t w = (((span * (87 + ((56 * (int32_t)(h >> 20)) >> 12))) >> 8) * grown) >> 8, m = a + ((span * (92 + ((72 * (int32_t)(h & 4095)) >> 12))) >> 8) - (w >> 1);
  split(a, m, q, level + 1, mix(h, 1)), split(m, m + w, 1 - q, level + 1, mix(h, 2)), split(m + w, b, q, level + 1, mix(h, 3));
}
static void rule(uint32_t seed, int32_t edge) {  // marks the bands on the ruler: a band of one side opens inside every band of the other, and then one inside each of those
  side_ = -1;
  int32_t a = -(int32_t)(mix(seed, 94) % 640), q = mix(seed, 95) & 1;
  for (uint32_t i = 0; a < REACH + 8; i++, q ^= 1) {
    const int32_t w = 624 + (int32_t)(mix(seed, 100 + i) & 255);
    split(a, a + w, q, 0, mix(seed, 300 + i)), a += w;
  }
  lay();
  paint(hard_[edge + 48], 0, edge + 48);  // nothing ends less than six LEDs from the edge or from the point the arcs run round
  int32_t sum = 0;
  for (int32_t i = 0; i < 8; i++) sum += hard_[i];
  for (int32_t i = 0; i < REACH; i++) soft_[i] = (uint8_t)((sum * 7 + 4) >> 3), sum += hard_[i + 8] - hard_[i];  // the edge of a band is one LED wide
}
static void cut(int32_t e) {  // puts the ruler on the panel, across or down, and bends it round a point off its edge
  const uint32_t seed = seed_[e];
  const bool down = e != 0;
  const int32_t near = mix(seed, 91) & 1 ? 1 : -1, far = (down ? 50 : 80) + (int32_t)(mix(seed, 97) % 17), flat = most(0, 96 - k_[3]), bend = ((flat * flat * 1284) >> 7) / far, fold = ((most(0, k_[3] - 84) * 13) >> 3) * near;  // 65536 divided by how far away the point is
  rule(seed, FROM - 4 * least(65536 / most(1, bend), down ? 64 : 128));
  const int32_t aside = down ? (int32_t)(mix(seed, 93) % 90) - 45 : (int32_t)(mix(seed, 92) % 56) - 28, shift = e * 3, keep = 255 - (7 << shift);
  int32_t r = 1024;
  for (int32_t y = 0; y < H_; y++) {
    uint8_t* const o = cell_ + y * W_;
    for (int32_t x = 0, last = 0; x <= W_; x += 4) {  // exact at every fourth LED, and straight between
      const int32_t p = x * 2 + 1 - W_, q = y * 2 + 1 - H_, a = near * (down ? p : q), b = (down ? q : p) - aside * 2;
      const int32_t t = a * 256 + ((bend * (a * a + b * b)) >> 10), v = most(1024, 1048576 + ((bend * t) >> 4));
      for (int32_t i = x ? 2 : 6; i; i--) r = (r + v / r) >> 1;
      const int32_t next = t * 128 / (1024 + r) + ((fold * (size((b & 127) - 64) - 32) * 16) >> 7) + FROM * 4;
      if (x)
        for (int32_t i = 0; i < 4; i++) {
          uint8_t& at = o[x - 4 + i];
          at = (uint8_t)((at & keep) | (soft_[clip((last + (((next - last) * i) >> 2)) >> 2, 0, REACH - 1)] << shift));
        }
      last = next;
    }
  }
}

static int32_t per_[2], ends_[12], fade_[2], red_, green_, blue_;
static inline int32_t till(int32_t end, int32_t v, int32_t p) {  // how much of an LED lies before an edge, 256 for all of it
  const int32_t left = end - v;
  return left >= p * 8 ? 256 : left <= p * -8 ? 0 : left * 16 / p + 128;
}
static inline int32_t lit(int32_t n, int32_t far, int32_t p) {
  const int32_t a = ((far + 8388608) & 16777215) - 8388608, h = p * 8;
  if (a < -h) return till(ends_[n + 1], -a, p);
  if (a >= h) return till(ends_[n], a, p);
  const int32_t f = (a + h) * 16 / p;
  return (till(ends_[n], 0, p) * f + till(ends_[n + 1], 0, p) * (256 - f)) >> 8;
}
static inline const uint8_t* shade(int32_t side, int32_t a, int32_t b) {  // the light of the first, the second and the third kind, 256 for one plate and never more than two
  int32_t sum = lit(side * 2, a, per_[0]);
  if (fade_[0]) sum += (lit(side * 2 + 4, b, per_[1]) * fade_[0]) >> 8;
  if (fade_[1]) sum += (lit(side * 2 + 8, a + 8388608, per_[0]) * fade_[1]) >> 8;
  return ink_[side][least(512, sum) >> 1];
}
static void tone(int32_t part, int32_t a, int32_t b, int32_t all) {  // the front where it is paper, the back where it is open, and both on the cut between them
  const int32_t open = (part * 293) >> 3;
  for (int32_t side = 0; side < 2; side++) {
    const int32_t much = ((side ? open : 256 - open) * all) >> 8;
    if (!much) continue;
    const uint8_t* const c = shade(side, a, b);
    red_ += c[0] * much, green_ += c[1] * much, blue_ += c[2] * much;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!cell_) return;
  const int32_t less = (k_[0] * (HALVED * 2 - ((k_[0] * HALVED) >> 8))) >> 8;
  per_[0] = 83886080 / ((FULL * (512 - (less & 255))) >> ((less >> 8) + 9)), per_[1] = 83886080 / FULL;  // a sixteenth of an LED. There are 16777216 from a plate to the next of its kind, a bit more than three times its height. The second plate gets low as knob 1 goes up, and the third kind gets high
  const int32_t half = per_[0] * 8, rest = 256 - k_[0], low = most(0, (((rest * rest * rest) >> 13) * 9 >> 6) - 32), more = least(256, k_[0] * 3);
  fade_[0] = least(256, low * 64), fade_[1] = least(256, more * 64);
  int32_t u[2], dx[2], dy[2];
  for (int32_t i = 0; i < 2; i++) {
    int32_t at[5];
    for (int32_t j = 1; j < 5; j++) at[j] = wave((int32_t)(way_[j][i] >> 16));
    const int32_t turn = (int32_t)(way_[0][i] >> 16), nx = wave(turn + 16384), ny = wave(turn);
    const int32_t o = clip((at[1] * 720) >> 8, -16384, 16384), lean = (14700 * ((o * (49152 - ((o * o) >> 14))) >> 15)) >> 14, c = wave(lean), h = wave(lean + 16384);  // it leans to one side, comes up fast and goes over to the other
    for (int32_t side = 0; side < 2; side++) {  // a place is lit where the plate takes up more than a third of its sky. That is all of it from the line to a straight edge, and one edge lies before the line and one past it
      const int32_t reach = 25600 + (((side ? -11000 : 11000) * at[4]) >> 14), over = ((side ? -reach : reach) * c) >> 14, up = (((reach * h) >> 14) * 90) >> 8, n = (i * 2 + side) * 2;
      ends_[n] = (up + over) * 1024 / 5, ends_[n + 1] = (up - over) * 1024 / 5;
    }
    dx[i] = (nx * per_[i]) >> 10, dy[i] = (ny * per_[i]) >> 10;
    if (i) {
      u[1] = -((((WIDE[0] * at[2]) >> 14) * dx[1] + ((WIDE[1] * at[3]) >> 14) * dy[1]) >> 4);  // the second wanders about the middle
    } else {
      const int32_t go = 16384 - size(((int32_t)((way_[2][0] >> 16) + 16384) & 65535) - 32768);
      u[0] = -((((32 * size(nx) + 64 * size(ny)) >> 10) * ((go * 35) >> 5)) >> 14) * per_[0];  // the first goes all the way across and off the panel
    }
    u[i] -= (63 * dx[i] + 127 * dy[i]) >> 1;
  }
  for (int32_t i = 0; i < 4; i++) ends_[8 + i] = (ends_[i ^ 1] >> 8) * more, ends_[4 + i] = (ends_[4 + i] >> 8) * low;  // the third kind leans the other way
  for (int32_t e = 0; e < 2; e++)
    if (stale_ & (1 << e)) cut(e);
  stale_ = 0;
  const uint8_t* cell = cell_;
  for (int32_t y = 0; y < H_; y++) {
    int32_t a = u[0] + y * dy[0], b = u[1] + y * dy[1];
    for (int32_t x = 0; x < W_; x++, a += dx[0], b += dx[1]) {  // the sheet past the line of the first plate is cut one way, and the sheet before it the other
      const int32_t c = *cell++, on = a < -half ? 0 : a < half ? (a + half) * 16 / per_[0] : 256, part = on ? c & 7 : c >> 3;
      if (!(on & 255) && (part == 0 || part == 7)) {  // nearly every LED lies wholly in one band
        const uint8_t* const v = shade(part ? 1 : 0, on ? most(a, half) : least(a, -half - 1), b);
        PFCanvas::setPixel(x, y, v[0], v[1], v[2]);
        continue;
      }
      red_ = green_ = blue_ = 0;
      if (on) tone(c & 7, most(a, half), b, on);
      if (on < 256) tone(c >> 3, least(a, -half - 1), b, 256 - on);
      PFCanvas::setPixel(x, y, (uint8_t)(red_ >> 8), (uint8_t)(green_ >> 8), (uint8_t)(blue_ >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace RectoVerso
