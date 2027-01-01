// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bearing Area
// Author:  patternflow-lab
// Lineage: original, pattern round 825, sheet 827. Two rough things laid on one
//          another touch at their highest grains alone, and pressed harder they
//          touch at more of them. From memory
// Twin:    incoming/pattern-study/patterns/bearing-area.js (the JavaScript is the source of truth)
//
// The device's copy of Bearing Area, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. How far an LED is from each of the three bars goes along a row by two
// additions, and a list per bar turns it into how hard the bar presses there.
// That is held against the height of the ground under the LED. The lists are made
// anew in every frame, up to a thousand places each, and the ground only while
// K2 moves. There are no floats in the drawing. 18 KB of statics, and 24 KB from
// PFMem for the stone and for what every LED was last touched by.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BearingArea {
const char* NAME = "Bearing Area";
const char* const KNOB_LABELS[4] = {"Load", "Grain", "Bend", "Stay"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, SPAN[4] = {32768.0f, 16384.0f, 65536.0f, 69719.0f};  // where the four knobs start, and what takes each from there to 65536
constexpr int32_t GLIDE = 136;  // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
constexpr int32_t BARS = 3, WIDE[3] = {20, 13, 6}, ROUND_[3] = {46, 34, 24};  // the black one and the two white ones: how far each presses to either side, and how broad a ring it is at the end of K3, in LEDs
constexpr int32_t TIP[3] = {0, 21900, 43800}, ACROSS[3] = {22, 27, 30}, DOWN[3] = {47, 58, 64};  // which way the tray tips for each, 65536 to a turn, and how hard it pulls across and down the panel, LEDs a second in a second
constexpr uint32_t SWAY = 287000, LILT = 193570;  // the tray tips round once in 15 seconds, 2^32 to a round in 1024ths of a second, and now ahead of that and now behind it, once in 22
constexpr int32_t STRAY = 11474;
constexpr int32_t ARM = 24, SIDE = 27, ENDS = 56, STIFF = 11, TWIST = 240;  // where a bar meets the sides of the tray: how far from its middle, how far out the sides are, how hard they throw it back, and how fast that turns it
constexpr int32_t DRAG = 333;  // a bar loses so much of its speed in a 1024th of a second, 2^18 to all of it
constexpr int32_t CALM = 1434, FLING[2] = {64, 88}, SPIN = 3000000, LEAN = 24000, SOON = 70;  // a tap: how long before the next counts in full, how fast it flings a bar across and down, how fast it turns it, how far the tray tips round, and how long the half of all that takes
constexpr int32_t DEEP = 1024;  // the pressure of a bar is looked up by how far off it is, 8 to an LED
constexpr int32_t STAY = 2200, SOONER = 600, EVERY = 256, RUB = 320, FRESH = 56, SLIM = 49152;  // how long a print stays at the top of K4, 1024 to a second, how much of that the first eighth of K4 adds to it, how long it is from one to the next, how long what a bar leaves behind right after a tap stays, how strong a mark is when it is new, 64 to all of it, and how slim K4 makes a bar, 16384 to half
constexpr int32_t NEAR_[3][2] = {{150, 2111}, {520, 520}, {256, 256}};  // the three grounds of K2 are one stone seen from nearer or farther. How far it is on it from one LED to the next beside it and to the one below, 256 to an LED
constexpr int32_t ROUGH[3] = {60, 210, 256};  // and how far up and down it goes there, 256 to all the way
constexpr int32_t PIECES = 48;
constexpr int32_t GROUND[3] = {240, 86, 40}, MARK[2][3] = {{14, 0, 12}, {255, 244, 222}};  // the bare ground, and what the bar below and those above leave on it
constexpr int32_t PLACE[3][2] = {{-8, -24}, {10, 30}, {0, 8}}, LIE[3] = {1335000, 6140000, 3204000};  // where the bars are when it is switched on and how they lie, each give or take

float loadK = 0.0f, grainK = 2.0f, bendK = 0.0f, stayK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], on_, part_;
static uint32_t seed_, sway_, lilt_;
static int32_t calm_, lean_, pu_[BARS], pv_[BARS], ps_[BARS];                      // what is left to come of a tap
static int32_t x_[BARS], y_[BARS], turn_[BARS], u_[BARS], v_[BARS], spin_[BARS];  // where a bar is and how fast it goes, 65536 to an LED, and how it lies, 2^24 to a turn
static int16_t bell_[513], press_[BARS][DEEP];
static int32_t last_[BARS], from_[BARS], fine_[BARS], nx_[BARS], ny_[BARS], bow_[BARS], ox_[BARS], oy_[BARS];
static uint8_t* stone_ = nullptr;
static uint16_t* mark_ = nullptr;  // what touched an LED last, and how long ago
static uint8_t ground_[W * H];
static int32_t seen_, gone_, stay_, rub_, beat_, rough_, load_, echo_;
static bool print_;
static uint8_t ink_[130][3];
static int32_t px_[PIECES], py_[PIECES], of_, du_, dv_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t cosine(int32_t t) { return sine(t + 16384); }

static void nearest(int32_t x, int32_t y) {  // the piece an LED is on, and how far it is from the middle of it, 16 to an LED. The stone has no edge: what goes out on one side comes in on the other
  for (int32_t i = 0, best = 1 << 30; i < PIECES; i++) {
    const int32_t u = ((x - px_[i] + 2560) & 1023) - 512, v = ((y - py_[i] + 5120) & 2047) - 1024, d = u * u + v * v;
    if (d < best) best = d, of_ = i, du_ = u, dv_ = v;
  }
}
static void split() {  // the stone is 48 pieces, each a flat face that leans its own way
  static int32_t lx[PIECES], ly[PIECES], up[PIECES], su[PIECES], sv[PIECES], has[PIECES];
  int16_t* const out = (int16_t*)mark_;  // borrowed until the marks are wiped
  uint16_t* const many = (uint16_t*)press_[0];
  for (int32_t i = 0; i < PIECES; i++) {
    const int32_t a = deal(65536), g = 1475 + deal(820);
    px_[i] = deal(1024), py_[i] = deal(2048), up[i] = deal(2048), lx[i] = (cosine(a) * g) >> 14, ly[i] = (sine(a) * g) >> 14;
  }
  for (int32_t n = 0; n < 2; n++) {  // each moves to the middle of what it has, and then they are more of a size
    for (int32_t i = 0; i < PIECES; i++) su[i] = sv[i] = has[i] = 0;
    for (int32_t y = 0; y < H; y += 2) for (int32_t x = 0; x < W; x += 2) nearest(x * 16, y * 16), su[of_] += du_, sv[of_] += dv_, has[of_]++;
    for (int32_t i = 0; i < PIECES; i++) if (has[i]) px_[i] = (px_[i] + su[i] / has[i]) & 1023, py_[i] = (py_[i] + sv[i] / has[i]) & 2047;
  }
  int32_t lo = 32767, hi = -32768;
  for (int32_t y = 0, p = 0; y < H; y++) for (int32_t x = 0; x < W; x++, p++) {
    nearest(x * 16, y * 16);
    const int32_t v = clip(up[of_] + ((lx[of_] * du_ + ly[of_] * dv_) >> 6), -32768, 32767);
    out[p] = (int16_t)v, lo = least(lo, v), hi = most(hi, v);
  }
  // the highest grain is 255 and the lowest 0, and there are as many of one height as of any other
  const int32_t wide = hi - lo + 1;
  for (int32_t i = 0; i < 1024; i++) many[i] = 0;
  for (int32_t p = 0; p < W * H; p++) many[(out[p] - lo) * 1023 / wide]++;
  for (int32_t i = 0, sum = 0; i < 1024; i++) {
    const int32_t m = many[i];
    many[i] = (uint16_t)((2 * sum + m) * 255 / (2 * W * H)), sum += m;
  }
  for (int32_t p = 0; p < W * H; p++) stone_[p] = (uint8_t)many[(out[p] - lo) * 1023 / wide];
}
static void lay(int32_t k2) {  // the ground under each LED. Between two of the three it is some of one and some of the other, and then set out again so that there are as many of one height as of any other
  static uint8_t even[256];
  const int32_t z = k2 < 8192 ? 0 : 1, f = clip((k2 - z * 8192) >> 5, 1, 255), g = 256 - f, less = least(f, g), more = most(f, g);
  for (int32_t i = 0; i < 256; i++) {
    const int32_t v = i < 128 ? i : 255 - i, w = v <= less ? v * v * 128 / (less * more) : (v * 2 - less) * 128 / more;
    even[i] = (uint8_t)clip(i < 128 ? w : 255 - w, 0, 255);
  }
  const int32_t ax = NEAR_[z][0], ay = NEAR_[z][1], bx = NEAR_[z + 1][0], by = NEAR_[z + 1][1];
  for (int32_t y = 0, p = 0; y < H; y++) {
    const int32_t ad = (y - 64) * ay + 16384, bd = (y - 64) * by + 16384;
    const uint8_t* const ar = stone_ + ((ad >> 8) & 127) * W;
    const uint8_t* const br = stone_ + ((bd >> 8) & 127) * W;
    for (int32_t x = 0, a = 8192 - 32 * ax, b = 8192 - 32 * bx; x < W; x++, p++, a += ax, b += bx) {  // past the edge of the stone it comes again with every grain at another height
      const int32_t i = (ar[(a >> 8) & 63] + (ad >> 15) * 97 + (a >> 14) * 75) & 255, j = (br[(b >> 8) & 63] + (bd >> 15) * 97 + (b >> 14) * 75) & 255;
      ground_[p] = even[(i * g + j * f) >> 8];
    }
  }
}

void setup() {
  seed_ = esp_random();
  if (!stone_) stone_ = (uint8_t*)PFMem::alloc(W * H);
  if (!mark_) mark_ = (uint16_t*)PFMem::alloc(W * H * 2);
  on_ = part_ = lean_ = gone_ = stay_ = rub_ = beat_ = rough_ = load_ = echo_ = 0, print_ = false, calm_ = CALM, seen_ = -1;
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  sway_ = (uint32_t)deal(65536) << 16, lilt_ = (uint32_t)deal(65536) << 16;
  for (int32_t i = 0; i < BARS; i++) {
    pu_[i] = pv_[i] = ps_[i] = 0;
    x_[i] = ((deal(33) - 16) + PLACE[i][0]) * 65536, y_[i] = ((deal(41) - 20) + PLACE[i][1]) * 65536;
    turn_[i] = (LIE[i] + (deal(65536) - 32768) * 40) & 0xffffff;
    u_[i] = (deal(41) - 20) * 65536, v_[i] = (deal(61) - 30) * 65536, spin_[i] = (deal(65536) - 32768) * 40;
  }
  for (int32_t i = 0, e = 16777216, by = 16777041; i <= 512; i++) {  // the pressure to either side of a bar, highest under it and nothing from 1.35 times its breadth
    bell_[i] = (int16_t)most(0, (((e >> 4) * 1096) >> 18) - 287), e = (int32_t)(((int64_t)e * by) >> 24), by = (int32_t)(((int64_t)by * 16776866) >> 24);
  }
  for (int32_t m = 0; m < 2; m++) for (int32_t i = 0; i < 65; i++) for (int32_t c = 0; c < 3; c++) ink_[m * 65 + i][c] = (uint8_t)(GROUND[c] + (MARK[m][c] - GROUND[c]) * i / 64);
  if (!stone_ || !mark_) return;
  split();
  for (int32_t p = 0; p < W * H; p++) mark_[p] = 65534;
}

static inline int32_t more(int32_t p, int32_t now, int32_t want, int32_t hard) { return p + ((want - now - p) >> 14) * hard; }  // up to that fast, however often it is tapped

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&loadK, &grainK, &bendK, &stayK};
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
  sway_ += SWAY * (uint32_t)t, lilt_ += LILT * (uint32_t)t;
  calm_ = least(CALM, calm_ + t);
  const bool hit = input.btnPressed[3];
  int32_t hard = 0;
  if (hit) hard = calm_ * 16384 / CALM, calm_ = 0, lean_ += (LEAN * hard) >> 14, rub_ = most(rub_, (RUB * hard) >> 14);
  const int32_t lean = lean_ * t / (t + SOON);  // a tap comes in over a few frames, most of it in the first
  rub_ = most(0, rub_ - ((t * 3) >> 2)), lean_ -= lean, sway_ += (uint32_t)lean << 16;
  const int32_t tip = (int32_t)(sway_ >> 16) + ((sine((int32_t)(lilt_ >> 16)) * STRAY) >> 14);
  const int32_t steps = (t >> 4) + 1;
  for (int32_t i = 0; i < BARS; i++) {
    const int32_t c = cosine(tip + TIP[i]), d = sine(tip + TIP[i]), gx = (c * ACROSS[i]) >> 6, gy = (d * DOWN[i]) >> 6;  // 256 to an LED a second in a second
    const int32_t to = tip + TIP[i] + lean_;
    if (hit) pu_[i] = more(pu_[i], u_[i], cosine(to) * FLING[0] * 4, hard), pv_[i] = more(pv_[i], v_[i], sine(to) * FLING[1] * 4, hard), ps_[i] = more(ps_[i], spin_[i], spin_[i] < 0 ? -SPIN : SPIN, hard);
    const int32_t pu = (pu_[i] >> 6) * t / (t + SOON) * 64, pv = (pv_[i] >> 6) * t / (t + SOON) * 64, ps = (ps_[i] >> 6) * t / (t + SOON) * 64;
    pu_[i] -= pu, pv_[i] -= pv, ps_[i] -= ps, u_[i] += pu, v_[i] += pv, spin_[i] += ps;
    for (int32_t n = 0, gone = 0; n < steps; n++) {
      const int32_t h = t * (n + 1) / steps - gone;
      gone += h;
      // a bar rolls across itself and hardly slides along itself
      const int32_t a = turn_[i] >> 8, nx = cosine(a), ny = sine(a), f = (gx * nx + gy * ny) >> 14, g = (((gx * -ny + gy * nx) >> 14) * 90) >> 8;
      int32_t fx = (f * nx - g * ny) >> 14, fy = (f * ny + g * nx) >> 14, w = 0;
      for (int32_t e = -1; e < 2; e += 2) {  // the sides of the tray throw an end back
        const int32_t x = (x_[i] >> 8) - ((e * ARM * ny) >> 6), y = (y_[i] >> 8) + ((e * ARM * nx) >> 6), ox = clip(mag(x) - SIDE * 256, 0, 5120) * STIFF, oy = clip(mag(y) - ENDS * 256, 0, 5120) * STIFF;
        const int32_t px = x < 0 ? ox : -ox, py = y < 0 ? oy : -oy;
        fx += px, fy += py, w += e * ((px * nx + py * ny) >> 14);
      }
      const int32_t drag = (h * DRAG) >> 8;
      u_[i] += ((fx * h) >> 2) - ((u_[i] * drag) >> 10), v_[i] += ((fy * h) >> 2) - ((v_[i] * drag) >> 10);
      spin_[i] += ((((w * TWIST) >> 5) * h) >> 5) - ((spin_[i] * drag) >> 10);
      x_[i] += (u_[i] * h) >> 10, y_[i] += (v_[i] * h) >> 10, turn_[i] = (turn_[i] + ((spin_[i] * h) >> 10)) & 0xffffff;
    }
  }
  // how hard a bar presses, by how far off it is. K1 presses harder, and then it touches farther out as well
  const int32_t k1 = k_[0] >> 1, k2 = k_[1] >> 2, k3 = k_[2] >> 2, k4 = k_[3] >> 2;
  const int32_t low1 = (k1 * (24576 - (k1 >> 1))) >> 14, up1 = k1 - 16384;  // K1 does most in its first clicks
  const int32_t full = up1 < 0 ? 3000 + ((1588 * low1) >> 14) : 4588 + ((3686 * up1) >> 14);  // 4096 takes every grain
  const int32_t broad = ((up1 < 0 ? 1400 + ((2696 * low1) >> 14) : 4096 + ((4506 * up1) >> 14)) * (16384 - ((k3 * 2458) >> 14))) >> 14;  // 4096 is as broad as it opens
  const int32_t wider = k2 < 8192 ? 1640 + ((k2 * 2456) >> 13) : 4096 + ((k2 - 8192) >> 3), fewer = k2 < 8192 ? 4096 : 4096 - ((k2 - 8192) >> 4);  // on rough ground a bar touches farther out and not everywhere
  const int32_t load = (full * fewer) >> 12;
  const int32_t bent = (k3 * (24576 - (k3 >> 1))) >> 14;
  const int32_t rest = 16384 - k4, echo = ((16384 - ((rest * rest) >> 14)) * (SLIM >> 7)) >> 7;  // and so does K4
  load_ = load, echo_ = echo, stay_ = (STAY * k4 + SOONER * least(k4 * 8, 16384)) >> 14, gone_ = least(8191, gone_ + t), beat_ += t;
  if (beat_ >= EVERY) beat_ %= EVERY, print_ = true;
  rough_ = k2 < 8192 ? ROUGH[0] + (((ROUGH[1] - ROUGH[0]) * k2) >> 13) : ROUGH[1] + (((ROUGH[2] - ROUGH[1]) * (k2 - 8192)) >> 13);
  for (int32_t i = 0; i < BARS; i++) {
    const int32_t a = (turn_[i] >> 8) + ((bent * 10923) >> 14), nx = cosine(a), ny = sine(a), bow = bent * 4 / ROUND_[i], out = (ROUND_[i] * bent) >> 6;  // bow: how far it bends in an LED, 65536 to one. out: the middle of a ring stays where the middle of the bar was
    nx_[i] = nx, ny_[i] = ny, bow_[i] = bow, ox_[i] = (x_[i] >> 8) + ((nx * out) >> 14), oy_[i] = (y_[i] >> 8) + ((ny * out) >> 14);
    // An LED knows only the square of how far it is from the middle of a ring, less that of the ring. In the list this is turned into how far it is from the bar
    const int32_t r = (((WIDE[i] * broad) >> 4) * wider) >> 12, reach = (r * 5530) >> 12, far = reach + ((((reach * bow) >> 12) * reach) >> 13), ring = bow ? 16777216 / bow : 1 << 30;  // 256 to an LED
    const int32_t low = reach < ring ? reach - ((((reach * bow) >> 12) * reach) >> 13) : ring >> 1, all = far + low;
    int32_t fine = 5;
    while (all >> fine >= DEEP - 2) fine++;
    fine_[i] = fine + 8, from_[i] = low;
    const int32_t last = all >> fine, per = 24838144 / r;
    int16_t* const list = press_[i];
    int32_t e = -least(reach, ring);  // the whole way in, or only to the middle of the ring
    for (int32_t j = 0; j <= last; j++) {
      const int32_t want = (j << fine) + ((1 << fine) >> 1) - low;
      e += (want - e - ((((e * bow) >> 12) * e) >> 13)) * 4096 / most(512, 4096 + ((e * bow) >> 12));
      const int32_t p = (bell_[least(512, (mag(e) * per) >> 16)] * load) >> 12;
      list[j] = (int16_t)most(0, p + (((p - load) * echo) >> 14));  // K4 leaves it only its core
    }
    last_[i] = last;
  }
  if (k2 != seen_ && stone_) seen_ = k2, lay(k2);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!stone_ || !mark_) return;
  const int16_t *const pa = press_[0], *const pb = press_[1], *const pc = press_[2];
  const int32_t sa = fine_[0], sb = fine_[1], sc = fine_[2], wa = bow_[0], wb = bow_[1], wc = bow_[2], gone = gone_, rub = rub_, stay = stay_ + RUB, fade = FRESH * 65536 / most(stay_, RUB), rough = rough_;  // a mark pales all the time it stays, so the bars stand out from what they left
  const bool all = rub > 0, print = print_ && !all;  // after a tap a bar leaves all of itself behind and not only prints
  const int32_t whole = (SLIM >> 14) + 1, less = (load_ * (SLIM - echo_)) >> 14, by = 268435456 / (16384 + echo_);
  const uint32_t la = last_[0], lb = last_[1], lc = last_[2];
  const uint8_t* ground = ground_;
  uint16_t* mark = mark_;
  gone_ = 0, print_ = false;
  for (int32_t y = 0; y < H; y++) {
    int32_t f[3], g[3];
    for (int32_t i = 0; i < 3; i++) {
      const int32_t u = -8064 - ox_[i], v = y * 256 - 16256 - oy_[i], p = u >> 3, q = v >> 3;
      f[i] = ((nx_[i] * u + ny_[i] * v) >> 6) + ((((p * p + q * q) >> 8) * bow_[i]) >> 3) + from_[i] * 256, g[i] = nx_[i] * 4 + ((bow_[i] * (u + 128)) >> 8);
    }
    int32_t fa = f[0], fb = f[1], fc = f[2], ga = g[0], gb = g[1], gc = g[2];
    for (int32_t x = 0; x < W; x++, ground++, mark++) {
      const uint32_t i = fa >> sa, j = fb >> sb, k = fc >> sc;  // short of the list is past its end as well
      const int32_t h = 2048 + (((*ground * 2 - 255) * rough) >> 5), p = i <= la ? pa[i] : 0, q = j <= lb ? pb[j] : 0, r = k <= lc ? pc[k] : 0;
      const int32_t a = q + r, c = least(p, 4740 - a * 2), w = a + h - 4096, b = c - h, on = w > b ? 1 : 0, n = clip(((on ? w : b) * 7) >> 6, 0, 64);  // what touches it now, and how well. Near a white one the black one lets go
      int32_t of = *mark & 1, age = least(32767, (*mark >> 1) + gone);  // what touched it last, and how long ago
      bool fresh = all && n > 32;
      if (fresh) of = on;
      if (print) {  // a bar prints as slim as it is at the top of K4, wherever K4 is, so that K4 finds what was printed before it was turned
        const int32_t d = most(0, ((q * whole - less) * by) >> 14) + most(0, ((r * whole - less) * by) >> 14), e = least(most(0, ((p * whole - less) * by) >> 14), 4740 - d * 2), up = d + h - 4096, down = e - h;
        if (most(up, down) > 292) fresh = true, of = up > down ? 1 : 0;
      }
      if (fresh) age = RUB - rub;
      *mark = (uint16_t)(age * 2 + of);
      const int32_t keep = clip(((stay - age) * fade) >> 16, 0, 64);
      const uint8_t* const t = ink_[n >= keep ? on * 65 + n : of * 65 + keep];
      PFCanvas::setPixel(x, y, t[0], t[1], t[2]);
      fa += ga, ga += wa, fb += gb, gb += wb, fc += gc, gc += wc;
    }
  }
  PFCanvas::present();
}
}  // namespace BearingArea
