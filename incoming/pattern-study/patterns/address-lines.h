// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Address Lines
// Author:  patternflow-lab
// Lineage: original, pattern round 762, sheet 764; the row address lines of a HUB75 panel (docs/panel-compatibility.md) and what a picture does when they are set wrong
// Twin:    incoming/pattern-study/patterns/address-lines.js (the JavaScript is the source of truth)
//
// The device's copy of Address Lines, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The light is three readings of a sine table an LED. While wires change
// places each LED's light is laid over four others by eighths of an LED, and
// where it goes is two additions from tables of 64 and 128. Choosing the next
// change is 23 trials of 13 wires, and happens once in a slide.
//
// Only the knobs are floats, and libm is never called. The panel being laid
// down is 16 KB and stays in fast memory with the tables, 22.5 KB in all.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace AddressLines {
const char* NAME = "Address Lines";
const char* const KNOB_LABELS[4] = {"Astray", "Cut", "Lay", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, B_ = 13;  // sockets 0 to 5 are worth 1 to 32 columns, 6 to 12 are worth 1 to 64 rows
constexpr uint8_t INK[5][21] = {  // seven steps of light each, from none
  {0, 0, 0, 5, 28, 34, 18, 74, 80, 104, 88, 86, 194, 124, 98, 242, 204, 172, 255, 249, 238},
  {0, 0, 0, 9, 21, 46, 24, 58, 104, 70, 80, 110, 178, 114, 80, 246, 198, 140, 255, 248, 230},
  {0, 0, 0, 27, 13, 42, 70, 36, 92, 112, 76, 84, 180, 140, 88, 238, 212, 156, 255, 250, 234},
  {0, 0, 0, 34, 13, 17, 92, 40, 44, 112, 86, 96, 140, 150, 174, 214, 226, 238, 255, 252, 248},
  {0, 0, 0, 18, 17, 20, 58, 56, 62, 106, 102, 106, 174, 168, 162, 234, 224, 206, 255, 252, 244},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};
constexpr int32_t LOW_X[5] = {5, 4, 3, 2, 2}, LOW_Y[5] = {5, 4, 3, 3, 2}, ROOM[5] = {4, 6, 12, 15, 18};  // the smallest wire of the column and of the row that may be touched, and how far out of order they can all get then
constexpr int32_t PAIRS = 23;
constexpr uint8_t PAIR[PAIRS][2] = {  // the changes of place there are: a socket with the next one in size, along a row, down a column, or from one to the other
  {0, 1}, {1, 2}, {2, 3}, {3, 4}, {4, 5}, {6, 7}, {7, 8}, {8, 9}, {9, 10}, {10, 11}, {11, 12},
  {0, 6}, {0, 7}, {1, 7}, {1, 8}, {2, 8}, {2, 9}, {3, 9}, {3, 10}, {4, 10}, {4, 11}, {5, 11}, {5, 12},
};
constexpr int32_t RATE[4] = {3650, 2400, 700, 1500};

float astrayK = 0.0f, cutK = 2.0f, layK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint16_t sum[N_];  // the light laid down so far, 64 to one
static uint8_t ink_[512][3];
static int16_t sin_[1024];
static int32_t k_[4], at_[B_], to_[B_], part[4], turn[4];  // the socket each wire is in, and the one it is on its way to
static int32_t xu[W_], yu[W_], gu[W_], xv[H_], yv[H_], gv[H_];
static int32_t last_ = -1, gone = 0, long_ = 1, dim_ = 0, rest = 500, call = 0, hold = 0, us_ = 0, lit = -1;
static uint32_t seed = 1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size_(int32_t q) { return q < 6 ? q : q - 6; }
static inline int32_t far_(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn
static int32_t next(uint32_t n) { seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5; return (int32_t)((seed >> 8) % n); }

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[(512 + i) & 1023] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  seed = esp_random();
  if (!seed) seed = 1;
  first = true, last_ = -1, gone = 0, long_ = 1, dim_ = 0, rest = 500, call = 0, hold = 0, us_ = 0, lit = -1;
  for (int32_t i = 0; i < 4; i++) part[i] = 0, k_[i] = 0;
  for (int32_t i = 0; i < B_; i++) at_[i] = to_[i] = i;
  for (int32_t i = 0; i < 3; i++) turn[i] = next(65536);
  turn[3] = 60000;  // how far they stray comes and goes, and it opens on the way up
}

static int32_t aim() {  // how far out of order they should be, and 0 is home
  const int32_t far = 84 + ((sine(turn[3]) * 60) >> 14), k = k_[0];
  return hold || call == 1 ? 0 : call == 2 ? 150 : k < 0 ? (far * (256 + k)) >> 8 : far + (((230 - far) * k) >> 8);
}
// How wrong the wires are. Out of order is asked for up to a point, but a wire
// that K2 or K3 leaves alone has to be in its own socket, and the less they are
// to stray the fewer small ones may.
static int32_t wrong(const int32_t* r) {
  const int32_t cut = most(0, (k_[1] + 128 + 2 * least(0, k_[0])) >> 8), g = k_[2], room = ROOM[cut] * 256;
  const auto low = [cut](int32_t q) { return q < 6 ? LOW_X[cut] : LOW_Y[cut]; };
  const int32_t want = aim(), much = (room * want) >> 8, lean = far_(g), some = (256 - lean) >> 7;  // K3 hands out how much of it may be in the row's wires and how much in the column's
  int32_t x = 0, y = 0, over = 0, bad = 0;
  for (int32_t t = 0; t < B_; t++) {
    const int32_t q = r[t], e = far_(size_(q) - size_(t)), c = (q < 6) != (t < 6) ? 1 : 0;
    if (t < 6) x += e; else y += e;
    over += c;
    bad += most(0, e - 1 - least(1, much >> 10));  // none goes so far that a big light is ground to a chessboard
    if (size_(t) < low(t) || size_(q) < low(q)) bad += e + c;
  }
  bad += most(0, x - ((much * (256 - g)) >> 17) - some) + most(0, y - ((much * (256 + g)) >> 17) - some) + most(0, over - (most(0, 140 - lean) >> 5));
  return bad * 2048 + most(0, far_((x + y + over) * 256 - much) - least(512, want * 8));
}
static void swap_(int32_t* r, int32_t a, int32_t b) { for (int32_t t = 0; t < B_; t++) r[t] = r[t] == a ? b : r[t] == b ? a : r[t]; }
static void change(int32_t* r, int32_t many) {  // the best change of place there is, or one of the best, and then the best of the others that can go along with it
  const bool home = !aim();
  int32_t used = 0, last = -1;
  for (int32_t m = 0; m < many; m++) {
    const int32_t now = wrong(r);
    const bool lost = now > (home ? 0 : 1024);
    int32_t best = 0x7fffffff, n = 0, pick = -1;
    if (!home) for (int32_t j = 0; j < PAIRS; j++) {
      const int32_t a = PAIR[j][0], b = PAIR[j][1];
      if (((used >> a) & 1) || ((used >> b) & 1)) continue;
      swap_(r, a, b);
      const int32_t w = wrong(r) + (!lost && (j == last_ || (j > 10 && a < 4)) ? 600 : 0);  // the last one is not taken back while there is another, and small blocks seldom go from a row to a column
      swap_(r, a, b);
      if ((m || lost) && w >= now) continue;
      if (w < best) best = w, n = 0;
      if (w == best && !next((uint32_t)++n)) pick = j;
    }
    int32_t a = -1, b = -1;
    if (pick >= 0) a = PAIR[pick][0], b = PAIR[pick][1];
    else if (lost) for (int32_t t = B_ - 1; t >= 0 && a < 0; t--) if (r[t] != t && !((used >> t) & 1) && !((used >> r[t]) & 1)) a = r[t], b = t;  // on the way home, or when no small step helps, a wire goes straight back to its own socket
    if (a < 0) break;
    last = pick, used |= 1 << a | 1 << b;
    swap_(r, a, b);
  }
  last_ = last;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&astrayK, &cutK, &layK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 || i == 2 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 60; i++) change(at_, 1);
    for (int32_t t = 0; t < B_; t++) to_[t] = at_[t];
  }
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = us_ / 1000;
  us_ -= ms * 1000;
  for (int32_t i = 0; i < 4; i++) { const int32_t v = part[i] + ms * RATE[i], n = v / 1000; part[i] = v - n * 1000, turn[i] = (turn[i] + n) & 65535; }
  if (input.btnPressed[0]) {
    int32_t d = 0;
    for (int32_t t = 0; t < B_; t++) d += to_[t] != t ? 1 : 0;
    call = d ? 1 : 2, hold = 0;
  }
  const int32_t w = wrong(to_);
  const bool off = w > (aim() ? 6000 : 0);  // a turned knob or a tap is in a hurry
  if (gone < long_) {
    gone = least(long_, gone + (off ? ms + (ms >> 1) : ms));
    if (gone == long_) for (int32_t t = 0; t < B_; t++) at_[t] = to_[t];
    return;
  }
  rest -= ms, hold = most(0, hold - ms);
  if (call && !off) hold = call == 1 ? 2200 : 0, call = 0, rest = 1200;
  if (hold || (rest > 0 && !off) || (!w && k_[0] < -250 && !call)) return;
  change(to_, off ? 3 : 1);
  gone = 0, long_ = 800, dim_ = 0, rest = 300 + next(500);
  for (int32_t z = 0; z < 2; z++) {  // along a row and then down a column: how far they go, and how many stripes go past an LED on the way
    int32_t far = 0, fine = 7;
    for (int32_t t = 0; t < B_; t++) {
      const int32_t a = at_[t], b = to_[t];
      if (a != b && (b > 5) == (z > 0)) far = most(far, 1 << size_(b)), fine = least(fine, size_(b));
      if (a != b && (a > 5) == (z > 0)) far = most(far, 1 << size_(a)), fine = least(fine, size_(a));
      if ((a > 5) == (z > 0) && size_(t) > 2 && size_(t) > size_(a)) fine = least(fine, size_(a));
    }
    const int32_t past = (far * (off ? 224 : 128)) >> fine;  // 256 to a stripe and the dark beside it
    long_ = most(most(long_, 800 + far * 24), least(2000, past * 2)), dim_ = most(dim_, clip(past - 1000, 100, 256));
  }
}

static void dye() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 112) * 8, 0, 256);
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = i < 208 ? i * 6 : 1248 + ((i - 208) * 288) / (i - 208 + 150), j = v >> 8, g = v & 255;  // where two lights lie on each other it climbs on, but slower and slower
    for (int32_t z = 0; z < 3; z++) {
      const auto at = [&](int32_t n) { return INK[n][j * 3 + z] * (256 - g) + INK[n][j * 3 + 3 + z] * g; };
      ink_[i][z] = (uint8_t)((at(l) * (256 - f) + at(l + 1) * f) >> 16);
    }
  }
}

static inline int32_t ease(int32_t p) { return (((p * p) >> 12) * (12288 - 2 * p)) >> 12; }  // 4096 is all the way there
static inline void lay(int32_t i, int32_t v) { sum[i] = (uint16_t)least(65535, sum[i] + v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit) lit = k_[3], dye();
  const int32_t p = (gone * 4096) / long_, along = ease(p), before = ease(least(4096, (p * 3) >> 1)), then = ease(most(0, ((p * 3) >> 1) - 2048));
  const bool still = gone == long_;
  const int32_t dim = 256 - ((dim_ * least(256, least(p, 4096 - p) >> 1) * 248) >> 16);  // a block that carries fine stripes goes out on its way and comes up again where it lands, or it would flicker
  for (int32_t u = 0; u < W_; u++) xu[u] = yu[u] = gu[u] = 0;
  for (int32_t v = 0; v < H_; v++) xv[v] = yv[v] = gv[v] = 0;
  for (int32_t t = 0; t < B_; t++) {
    const int32_t a = at_[t], b = to_[t];
    const bool turns = (a < 6) != (b < 6);  // a wire that goes from a row to a column takes its blocks along the row a little before it takes them down
    const int32_t e = turns ? before : along, f = turns ? then : along;
    const int32_t x = (a < 6 ? (1 << a) * (4096 - e) : 0) + (b < 6 ? (1 << b) * e : 0), y = (a > 5 ? (1 << (a - 6)) * (4096 - f) : 0) + (b > 5 ? (1 << (b - 6)) * f : 0);
    const int32_t go = (1 << b) - (1 << a);  // what is on its way has something here, and what stays put has nothing
    if (t < 6) { for (int32_t u = 0; u < W_; u++) if ((u >> t) & 1) xu[u] += x, yu[u] += y, gu[u] += go; }
    else for (int32_t v = 0; v < H_; v++) if ((v >> (t - 6)) & 1) xv[v] += x, yv[v] += y, gv[v] += go;
  }
  const int32_t lean = 563 + ((sine(turn[2]) * 200) >> 14), tall = 560 + ((sine(turn[2] * 2 + 9000) * 110) >> 14);
  if (!still) memset(sum, 0, sizeof sum);
  for (int32_t v = 0; v < H_; v++) for (int32_t u = 0; u < W_; u++) {
    const int32_t n = (sine((u - 32) * lean + (v - 64) * tall + turn[0] + ((sine(v * 256 - u * 307 + turn[1]) * 13560) >> 14)) + 16384) >> 5;  // the broad light
    const int32_t r = 1024 - least(1024, far_(sine((v - 64) * 340 - (u - 32) * 560 + turn[1] + (n << 4))) >> 2);  // and the thin line that lies across it
    const int32_t l = ((((n * n) >> 10) * 132 + n * 26) >> 10) + ((((r * r) >> 10) * (64 + ((n * 92) >> 10))) >> 10);
    const int32_t x = xu[u] + xv[v], y = yu[u] + yv[v], i = (y >> 12) * W_ + (x >> 12);
    if (still) { sum[i] = (uint16_t)(l << 6); continue; }
    const int32_t f = (x >> 9) & 7, g = (y >> 9) & 7, m = gu[u] + gv[v] ? (l * dim) >> 8 : l, a = m * (8 - f), b = m * f;
    lay(i, a * (8 - g));
    if (f) lay(i + 1, b * (8 - g));
    if (g) { lay(i + W_, a * g); if (f) lay(i + W_ + 1, b * g); }
  }
  for (int32_t y = 0, i = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, i++) { const uint8_t* const c = ink_[least(511, 26 + (sum[i] >> 6))]; PFCanvas::setPixel(x, y, c[0], c[1], c[2]); }
  PFCanvas::present();
}
}  // namespace AddressLines
