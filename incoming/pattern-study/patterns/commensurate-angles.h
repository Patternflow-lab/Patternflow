// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Commensurate Angles
// Author:  patternflow-lab
// Lineage: original, pattern round 785, sheet 787. That two layers turned over each other fall into step at a few angles and at no others is what M. L. Kronberg and F. H. Wilson found in the grains of recrystallized copper (1949). From memory. Round 774, Detailed Balance, also kept the number of lights as it was, and moved them about on a grid
// Twin:    incoming/pattern-study/patterns/commensurate-angles.js (the JavaScript is the source of truth)
//
// The device's copy of Commensurate Angles, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Seven rounds of doubling make the 128 threads, 127 looks in a sine
// table and as many in its cosine. A straight thread takes one division, two
// when knob 3 cuts it, and after that every line it crosses is three additions,
// two products and two LEDs in a buffer of its own. Knob 2 makes a circle of
// every thread. That takes some two dozen corners, without a division, and
// seven pieces that touch the panel, with four more divisions each. The color
// comes out of a table once for every LED.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CommensurateAngles {
const char* NAME = "Commensurate Angles";
const char* const KNOB_LABELS[4] = {"Bow", "Horizon", "Dashes", "Planes"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, WIDE = 66, CUTS = 7, MANY = 128, HALF_ = 14336, FIRST_ = 8704, ONE = 64;  // the buffer with an LED to spare on either side, how often the bundle is halved and how many threads that makes, half of a thread's length and half of the first cut, 256 to an LED, and the light of one thread in an LED
constexpr int32_t PERIOD = 4096, ZERO = 1048576;  // knob 3 cuts a thread every sixteen LEDs, and where along it the count starts
constexpr int32_t SIDE_X = -575, SIDE_Y = -643;  // which way the point lies where knob 2 has all the threads meet, and how near it comes, seventy-six LEDs from the middle of the panel
constexpr int32_t HOLD = 300, MOVE = 2100, BEAT = HOLD + MOVE;  // how long the threads lie still and how long they take to the next place, in ms

struct Place {  // the angle all halves turn by, in degrees, which of the seven cuts turn and which way, how the whole lies, 48 to a turn, and how far its middle is from the panel's, in LEDs
  int16_t angle;
  char cuts[CUTS + 1];
  int8_t lie, right, down;
};
static const Place MESH[16] = {
    {45, "+000+0-", 1, 7, 12}, {30, "000+0++", 1, -6, -17}, {30, "000-0-+", 3, 9, -18}, {30, "++00-++", 22, -1, -19},
    {45, "000++++", 5, 0, -22}, {30, "++00-++", 20, 3, -7}, {45, "+0000--", 2, -2, -19}, {45, "0+000-+", 4, 4, -19},
    {45, "0000+0-", 19, 10, 6}, {45, "+0000++", 14, 3, 15}, {30, "000+-0-", 10, 6, -10}, {30, "+00-+0+", 2, 7, -11},
    {30, "0+00+--", 18, 7, 24}, {45, "-+000-+", 18, 9, -11}, {30, "+0+-00-", 19, 2, 20}, {45, "0-000+-", 23, -5, -24},
};
static const Place FEW[12] = {  // and the ones where every thread ends up in a handful of lines
    {90, "+-0+-0+", 17, -7, -9}, {90, "-0-000-", 9, 6, 5}, {90, "0+00++-", 22, 3, -23}, {90, "+--00+0", 6, -9, -21},
    {90, "++0-+0-", 4, 2, 9}, {90, "-+0+00-", 20, -4, -17}, {90, "-0+000-", 17, -3, -13}, {90, "0---00+", 7, -4, 3},
    {90, "-+-++++", 13, -4, -5}, {90, "---0+0+", 8, -2, 22}, {90, "0+0++0+", 6, 8, -6}, {90, "+0-0-++", 21, -5, -5},
};
constexpr int32_t GLOW[7][4] = {{0, 0, 0, 0}, {64, 0, 46, 58}, {160, 0, 74, 92}, {320, 0, 104, 126}, {576, 110, 196, 170}, {896, 255, 224, 176}, {2048, 255, 252, 236}};  // the color of so much light, 64 to a thread. Up to three threads it stays dark, so that a weave can swing fast and not flash
constexpr int32_t LOW_[4] = {0, 0, 0, 15}, HIGH_[4] = {256, 512, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {0.0f, 0.0f, 0.0f, 0.06f}, TO[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // and as the knobs have them

float bowK = 0.0f, horizonK = 2.0f, dashesK = 0.0f, planesK = 0.06f;  // where the Lab opens them

static int16_t sin_[1025];
static uint8_t glow_[256][3];
static uint16_t* light_ = nullptr;  // how much light lies on every LED
static int32_t k_[4], x_[MANY], y_[MANY], a_[MANY], from_[10], to_[10], last_[2], swing_, beat_, t_, part_;
static uint32_t dice;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wave(int32_t a) {  // 16384 to one, 65536 to a turn
  const int32_t j = (a & 65535) >> 6;
  return sin_[j] + (((sin_[j + 1] - sin_[j]) * (a & 63)) >> 6);
}
static int32_t roll(uint32_t n) {
  dice ^= dice << 13, dice ^= dice >> 17, dice ^= dice << 5;
  return (int32_t)((dice >> 8) % n);
}

static void deal() {  // where they go next: two weaves, and then a place with only a few lines
  memcpy(from_, to_, sizeof(from_));
  const int32_t few = beat_ % 3 == 2 ? 1 : 0, n = few ? 12 : 16;
  int32_t j = roll((uint32_t)n);
  if (j == last_[few]) j = (j + 1) % n;
  last_[few] = j, beat_ = (beat_ + 1) % 3;
  const int32_t hand = roll(2) ? 1 : -1;  // each of them comes as it is or in a mirror
  const Place& p = few ? FEW[j] : MESH[j];
  const int32_t turn = (int32_t)p.angle * 65536 / 360;
  for (int32_t i = 0; i < CUTS; i++) to_[i] = (p.cuts[i] == '+' ? hand : p.cuts[i] == '-' ? -hand : 0) * turn;
  swing_ = ((hand * ((int32_t)p.lie * 65536 / 48) - from_[7] + 16384) & 32767) - 16384;  // the whole never has to turn more than a quarter
  to_[7] = (from_[7] + swing_) & 65535, to_[8] = 8192 + hand * p.right * 256, to_[9] = 16384 + p.down * 256;
}

void setup() {
  dice = esp_random() | 1u;
  if (!light_) light_ = (uint16_t*)PFMem::alloc(WIDE * H_ * sizeof(uint16_t));
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15, part_ = 0, swing_ = 0, beat_ = 0, t_ = HOLD + 400, last_[0] = last_[1] = -1;
  memset(to_, 0, sizeof(to_));
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14;
    sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[1024 - i] = (int16_t)-v;
  }
  for (int32_t i = 0, j = 0; i < 256; i++) {
    while (j < 5 && i * 8 >= GLOW[j + 1][0]) j++;
    const int32_t *const a = GLOW[j], *const b = GLOW[j + 1], f = (i * 8 - a[0]) * 256 / (b[0] - a[0]);
    for (int32_t z = 0; z < 3; z++) glow_[i][z] = (uint8_t)(a[z + 1] + (((b[z + 1] - a[z + 1]) * f) >> 8));
  }
  deal(), deal();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bowK, &horizonK, &dashesK, &planesK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000, t_ += ms;
  if (input.btnPressed[3]) t_ = 0, deal();  // they are there at once
  if (t_ >= BEAT) t_ -= BEAT, deal();
}

static inline int32_t way(int32_t i, int32_t e) { return from_[i] + (((to_[i] - from_[i]) * e) >> 12); }
static inline void add(uint16_t& at, int32_t v) { at = (uint16_t)least(65535, at + v); }

static bool cut_;
static int32_t dash_, each_;

// A piece is one LED for every line it crosses, or for every column if it lies flatter than that, shared between two. l is how far along the thread it is, and bend is how far it turns in one LED, 32768 to a radian.
static void lay(int32_t x0, int32_t y0, int32_t l0, int32_t x1, int32_t y1, int32_t l1, int32_t bend) {
  const bool up = size(y1 - y0) >= size(x1 - x0);
  const int32_t run = up ? y1 - y0 : x1 - x0;
  if (!run) return;
  const bool on = run > 0;
  const int32_t along = on ? (up ? y0 : x0) : up ? y1 : x1, side = on ? (up ? x0 : y0) : up ? x1 : y1, wide = up ? W_ : H_;
  const int32_t first = most(0, (along + 127) >> 8), last = least(up ? H_ - 1 : W_ - 1, (along + size(run) - 129) >> 8), start = first * 256 + 128 - along, span = size(run);
  if (last < first) return;
  const int32_t lean = (up ? x1 - x0 : y1 - y0) * 16384 / run, pace = cut_ ? (l1 - l0) * 256 / run : 0, e = (lean * lean) >> 14, full = each_ + ((((each_ * e) >> 7) * 53) >> 14);
  const int32_t turn = up == on ? -bend : bend, sag = turn + ((turn * (((e * 3) >> 1) + ((((e * e) >> 14) * 85) >> 8))) >> 14);  // e is the slant squared, and between its ends the piece sags by as much as the circle it is part of
  int32_t f = (side - 128) * 256 + ((start * lean) >> 6) + ((((start * (start - span)) >> 8) * sag) >> 8), d = lean * 4 + (((start * 2 + 256 - span) * sag) >> 8), l = (on ? l0 : l1) + ((start * pace) >> 8);
  for (int32_t i = first; i <= last; i++, f += d, d += sag * 2, l += pace) {
    const int32_t g = f >> 16, h = (f >> 11) & 31;
    if (g < -1 || g >= wide) continue;
    const int32_t lit = cut_ ? (full * clip(dash_ + 128 - size((l & (PERIOD - 1)) - 2048), 0, 256)) >> 8 : full, here = (lit * (32 - h)) >> 5, next = (lit * h) >> 5;
    if (up) {
      uint16_t* const o = light_ + i * WIDE + g + 1;
      add(o[0], here), add(o[1], next);
    } else {
      uint16_t* const o = light_ + g * WIDE + i + 1;
      if (g >= 0) add(o[0], here);
      if (g < H_ - 1) add(o[WIDE], next);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!light_) return;
  const int32_t u = t_ < HOLD ? 0 : (t_ - HOLD) * 4096 / MOVE, go = (((u * u) >> 12) * u) >> 12;  // slow to leave and faster all the way, until they stop dead
  const int32_t w = most(0, (u * 3 - 4096) >> 1), late = (((w * w) >> 12) * w) >> 12;  // the four finer cuts set out a third of the way later and get there in the same frame, so a line that burns swings whole for a while before it comes apart
  const int32_t bow = k_[0] * 36, flat = k_[3] - 15, near = 512 - k_[1];
  x_[0] = way(8, go), y_[0] = way(9, go), a_[0] = from_[7] + ((swing_ * go) >> 12);
  for (int32_t i = 0, n = 1; i < CUTS; i++, n *= 2) {  // every bundle becomes two that lie side by side and turn against each other
    const int32_t far = FIRST_ >> i, turn = ((way(i, i < 3 ? go : late) * (i < 3 ? 256 : clip(706 - i * 75 - flat * 2, 0, 256))) >> 8) + (bow >> i);
    for (int32_t j = 0; j < n; j++) {
      const int32_t p = -(far * wave(a_[j])) >> 14, q = (far * wave(a_[j] + 16384)) >> 14;
      x_[j + n] = x_[j] + p, y_[j + n] = y_[j] + q, a_[j + n] = a_[j] + turn, x_[j] -= p, y_[j] -= q, a_[j] -= turn;
    }
  }
  memset(light_, 0, WIDE * H_ * sizeof(uint16_t));
  cut_ = k_[2] > 0;
  dash_ = 384 + (((256 - k_[2]) * (256 - k_[2]) * 13) >> 9);  // half of what is left of every sixteen LEDs
  each_ = (ONE - ((near * 12) >> 9) + ((((flat * flat * k_[1]) >> 19) * dash_) >> 11)) * (6144 + dash_ * 5) / (dash_ * 8);  // the light of one thread, which grows a little as there is less of it, and gives a little up where knob 2 crowds the threads
  const int32_t reach = HALF_ + near * 84, sx = (SIDE_X * near) >> 9, sy = (SIDE_Y * near) >> 9;  // the nearer the point, the longer the threads, so that the circles all but close
  for (int32_t j = 0; j < MANY; j++) {
    const int32_t g = wave(a_[j] + 16384), h = wave(a_[j]), to = (size(h) >= size(g) ? h : g) < 0 ? -1 : 1, c = g * to, z = h * to, x0 = x_[j] - 8192, y0 = y_[j] - 16384, mid = (x0 * c + y0 * z) >> 14;  // mid is how far its middle is from where it passes closest to the middle of the panel. The dashes and the corners are counted from there, so that threads on one line have them in one place
    if (!near) {
      const int32_t p = (reach * c) >> 14, q = (reach * z) >> 14;
      lay(x_[j] - p, y_[j] - q, ZERO + mid - reach, x_[j] + p, y_[j] + q, ZERO + mid + reach, 0);
      continue;
    }
    const int32_t fx = x0 - ((mid * c) >> 14), fy = y0 - ((mid * z) >> 14), bend = (((sx * (fy >> 2) + sy * (fx >> 2)) >> 10) * ((sx * c - sy * z) >> 14) - (4096 + ((sx * (fx >> 2) - sy * (fy >> 2)) >> 10)) * ((sx * z + sy * c) >> 14)) >> 12, arc = size(bend) > 1200 ? 3 : size(bend) > 600 ? 4 : 6;  // the circle's bend, and how long a piece of it may be, four LEDs to one
    int32_t px = 0, py = 0, pm = 0, pt = 0, seen = 0;  // the last corner: where it is times m, m, how far along the thread, and which sides of the panel it is off, 16 for all of them
    for (int32_t next = -reach - 24576, t = next;;) {  // a bent thread is laid piece by piece: every place w on it goes to w / (1 + s w), as complex numbers do it, which leaves the middle of the panel where it is and makes circles of lines
      const int32_t X = (fx + ((t * c) >> 14)) >> 2, Y = (fy + ((t * z) >> 14)) >> 2, u = 4096 + ((sx * X - sy * Y) >> 10), v = (sx * Y + sy * X) >> 10, m = (u * u + v * v) >> 12, p = X * u + Y * v, q = Y * u - X * v;
      if (t >= mid - reach) {
        const int32_t off = m < 819 ? 16 : (p < -2176 * m ? 1 : 0) | (p > 2176 * m ? 2 : 0) | (q < -4224 * m ? 4 : 0) | (q > 4224 * m ? 8 : 0);  // what comes too close to the place that goes to infinity is off the panel
        if (pm && !(off & 16) && !(off & seen)) lay(8192 + px / pm * 4, 16384 + py / pm * 4, ZERO + pt, 8192 + p / m * 4, 16384 + q / m * 4, ZERO + t, bend);
        px = p, py = q, pm = off & 16 ? 0 : m, seen = off, pt = t;
      }
      if (t >= mid + reach) break;
      const int32_t was = t;
      if (t == next) next += most(most(m < 400 ? 2048 : 1024, (m * (m > 8192 ? 2 : m > 4096 ? least(4, arc) : arc)) >> 2), most((size(p) - 2176 * m) >> 12, (size(q) - 4224 * m) >> 12));  // eight LEDs further along the circle, up to twenty-four on a wide one, or a quarter of the way to the panel if that is more
      t = least(next, mid + reach);
      if (was < mid - reach && t > mid - reach) t = mid - reach;  // and its two ends
    }
  }
  for (int32_t v = 0; v < H_; v++) {
    const uint16_t* const o = light_ + v * WIDE + 1;
    for (int32_t i = 0; i < W_; i++) {
      const uint8_t* const c = glow_[least(255, o[i] >> 3)];
      PFCanvas::setPixel(i, v, c[0], c[1], c[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace CommensurateAngles
