// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Right of Way
// Author:  patternflow-lab
// Lineage: original, pattern round 764, sheet 766; the traffic of two streams that cross (O. Biham, A. A. Middleton and D. Levine, 1992), from memory, with cars many times longer than the road is wide
// Twin:    incoming/pattern-study/patterns/right-of-way.js (the JavaScript is the source of truth)
//
// The device's copy of Right of Way, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. There are at most 1728 lines and usually a few hundred. Twenty times a
// second each looks at one LED and lights one and puts one out. A frame draws
// every line from its tail to its head, one table lookup an LED.
//
// Only the knobs are floats, and libm is never called. The lines take 14 KB,
// and which LEDs are taken is a bit each.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RightOfWay {
const char* NAME = "Right of Way";
const char* const KNOB_LABELS[4] = {"Crowd", "Reach", "Share", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, UP_ = 32, LANES = UP_ + 64, GAP = 3, TALL = 26, WIDE = 14, ALL = UP_ * TALL + 64 * WIDE;  // a lane every other LED, first the upright ones, the LEDs two lines in a lane keep between them, and how many lines a lane can hold
constexpr int32_t TICK = 50000, HOT = 12, COOL = 18, BASE = 80, FADE = 204, HALT = 12, WIDTH = 20, DEEP = 4, REST = 30, LEAN = 6, LATE = 48, MORE = 16, FULL = 9;  // twenty steps a second, what a step of waiting adds and a step of going takes, the light of a line that never waited, the steps it takes to turn round, how many lanes a body is wide, how many lines deep and how long it is till the next, how far it may lean and how late its last line may come, how much more room brings a body at once, and how full the panel should be
constexpr int32_t REACH[5] = {7, 12, 20, 32, 48};
constexpr uint8_t INK[5][36] = {  // for each pair, six steps of light for the level lines and six for the upright ones
  {0, 0, 0, 30, 32, 34, 74, 80, 84, 140, 148, 152, 210, 216, 216, 255, 255, 250, 0, 0, 0, 50, 26, 2, 124, 72, 8, 214, 142, 24, 252, 214, 116, 255, 251, 228},
  {0, 0, 0, 30, 30, 28, 76, 74, 68, 146, 140, 128, 214, 206, 190, 255, 250, 238, 0, 0, 0, 46, 6, 24, 120, 14, 48, 214, 46, 74, 252, 156, 128, 255, 242, 222},
  {0, 0, 0, 40, 16, 8, 104, 46, 22, 182, 98, 56, 238, 184, 140, 255, 244, 228, 0, 0, 0, 8, 20, 54, 18, 50, 126, 54, 110, 206, 160, 204, 244, 244, 250, 255},
  {0, 0, 0, 30, 32, 34, 74, 80, 84, 140, 148, 152, 210, 216, 216, 255, 255, 250, 0, 0, 0, 2, 32, 28, 4, 82, 70, 28, 150, 126, 150, 220, 200, 240, 254, 246},
  {0, 0, 0, 30, 30, 28, 76, 74, 68, 146, 140, 128, 214, 206, 190, 255, 250, 238, 0, 0, 0, 30, 30, 28, 76, 74, 68, 146, 140, 128, 214, 206, 190, 255, 250, 238},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float crowdK = 0.0f, reachK = 2.0f, shareK = 0.0f, tintK = 0.06f;  // where the Lab opens them

struct Line { int16_t at; uint8_t len, own, rank, heat, went; };  // where its upper or left end is, how long it is, the two numbers it drew when it came, one for its length and one for when it has to go, how hot it is, and whether it went on in the last step
static Line line_[ALL];
static uint8_t lev[N_], held[N_ / 8], who[N_ / 8], ink_[512][3], n_[LANES], due[LANES], kin[LANES], wait_[LANES];
static int32_t k_[4], way[2], halt_[2], turn_[2], some[2], rest_[2], more[2], busy = 0, us_ = 0, tick_ = 0, lit = -1;
static uint32_t seed = 1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t next() { seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5; return (int32_t)(seed >> 16); }
static inline int32_t home(int32_t l) { return l < UP_ ? l * TALL : UP_ * TALL + (l - UP_) * WIDE; }  // where a lane keeps its lines
static inline int32_t cell(int32_t l, int32_t p) { return l < UP_ ? p * W_ + l * 2 : (l - UP_) * 2 * W_ + p; }
static inline bool taken(int32_t i) { return (held[i >> 3] >> (i & 7)) & 1; }

void setup() {
  memset(held, 0, sizeof held), memset(n_, 0, sizeof n_), memset(due, 0, sizeof due), memset(kin, 0, sizeof kin), memset(wait_, 0, sizeof wait_), memset(line_, 0, sizeof line_);
  seed = esp_random();
  if (!seed) seed = 1;
  first = true, us_ = 0, tick_ = 0, busy = 0, lit = -1;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t z = 0; z < 2; z++) way[z] = 1, halt_[z] = 0, some[z] = 0, rest_[z] = 0, more[z] = 0;
  turn_[0] = 260 + (next() >> 8);
  turn_[1] = 420 + (next() >> 8);
}

static void out(int32_t l, int32_t i) { const int32_t e = home(l) + --n_[l]; for (int32_t j = i; j < e; j++) line_[j] = line_[j + 1]; }
static void add(int32_t l, int32_t i, int32_t at, int32_t len, int32_t u, int32_t rank) {
  for (int32_t j = home(l) + n_[l]; j > i; j--) line_[j] = line_[j - 1];
  n_[l]++;
  line_[i] = {(int16_t)at, (uint8_t)len, (uint8_t)u, (uint8_t)rank, 0, 0};
}
static int32_t reach(int32_t u) { const int32_t q = least(3, k_[1] >> 8), l = REACH[q] * 256 + (REACH[q + 1] - REACH[q]) * (k_[1] - q * 256); return most(2, (l * (128 + u)) >> 16); }
static int32_t room(int32_t z) {  // of 256 lines that come, how many may stay: more of the stream K3 leans to, and never none of the other, or nothing would be in the way
  const int32_t k = k_[0], c = 128 + (k < 0 ? (k * 72) >> 8 : k >> 1), g = z ? k_[2] : -k_[2];
  return least(256, (c * (256 + (g < 0 ? (g * 232) >> 8 : g))) >> 8);
}
static void lane(int32_t l) {
  const int32_t z = l < UP_ ? 1 : 0, far = z ? H_ : W_, d = way[z], b = home(l), full = some[z];
  const auto mark = [l, far](int32_t p, bool v) {
    if (p < 0 || p >= far) return;
    const int32_t i = cell(l, p);
    if (v) held[i >> 3] |= (uint8_t)(1 << (i & 7)), busy++; else held[i >> 3] &= (uint8_t)~(1 << (i & 7)), busy--;
  };
  for (int32_t m = 0; m < n_[l]; m++) {  // the one in front goes first
    const int32_t i = d > 0 ? b + n_[l] - 1 - m : b + m;
    Line& r = line_[i];
    const int32_t want = r.rank < full ? reach(r.own) : 0;
    for (int32_t c = want ? 1 : 3; c > 0 && r.len > want; c--) { mark(d > 0 ? r.at : r.at + r.len - 1, false); if (d > 0) r.at++; r.len--; }
    if (!r.len) { out(l, i), m--; continue; }
    r.went = 0;
    if (halt_[z]) continue;
    const int32_t h = d > 0 ? r.at + r.len : r.at - 1;
    const bool near = d > 0 ? i + 1 < b + n_[l] && line_[i + 1].at - h < GAP : i > b && h - line_[i - 1].at - line_[i - 1].len + 1 < GAP;
    if (near || (h >= 0 && h < far && taken(cell(l, h)))) { r.heat = (uint8_t)least(255, r.heat + HOT); continue; }
    mark(h, true), r.went = 1, r.heat = (uint8_t)most(0, r.heat - COOL);
    if (r.len < want) { r.len++; if (d < 0) r.at--; }  // a line grows by leaving its other end where it is
    else mark(d > 0 ? r.at : r.at + r.len - 1, false), r.at += d;
    if (d > 0 ? r.at >= far : r.at + r.len <= 0) out(l, i), m--;
  }
  if (wait_[l]) { wait_[l]--; return; }
  if (!due[l] || halt_[z] || n_[l] == (z ? TALL : WIDE)) return;
  for (int32_t c = 0; c < 2; c++) if (taken(cell(l, d > 0 ? c : far - 1 - c))) return;
  const int32_t e = b + n_[l], u = clip(kin[l] + (next() >> 11) - 16, 0, 255), n = reach(u), r = (next() * full) >> 16;
  if (d > 0 ? e > b && line_[b].at < GAP : e > b && line_[e - 1].at + line_[e - 1].len > far - GAP) return;
  due[l]--, add(l, d > 0 ? b : e, d > 0 ? -n : far, n, u, r);
}
static void plant(int32_t l, int32_t p, int32_t u, int32_t r) {  // a line that starts where it is, as one LED, and grows
  const int32_t b = home(l), e = b + n_[l], c = cell(l, p);
  if (n_[l] == (l < UP_ ? TALL : WIDE) || taken(c)) return;
  int32_t i = b;
  while (i < e && line_[i].at < p) i++;
  if ((i > b && p - line_[i - 1].at - line_[i - 1].len < GAP) || (i < e && line_[i].at - p <= GAP)) return;
  held[c >> 3] |= (uint8_t)(1 << (c & 7)), busy++, add(l, i, p, 1, u, r);
}
static void send(int32_t z, bool here) {  // the next body of lines: which lanes, how many one behind the other, and how long
  const int32_t m = some[z], lanes = z ? UP_ : LANES - UP_, far = z ? H_ : W_, wide = most(1, (m * (WIDTH + ((next() * WIDTH) >> 16))) >> 7), deep = 1 + ((next() * (DEEP + ((least(0, k_[0]) * 3) >> 8))) >> 16), u = next() >> 8, lean = ((next() * (2 * LEAN + 1)) >> 16) - LEAN, mid = 8 + ((next() * (far - 16)) >> 16);
  int32_t from = 0, fewest = -1;
  for (int32_t t = 0; t < 2; t++) {  // of two places, the emptier one
    const int32_t a = ((next() * (lanes + (wide >> 1))) >> 16) - (wide >> 1), b = most(0, a), e = least(lanes, a + wide);
    int32_t n = 0;
    for (int32_t i = b; i < e; i++) { const int32_t l = z ? i : UP_ + i; n += n_[l] + due[l]; }
    n = (n * 256) / (e - b);
    if (fewest < 0 || n < fewest) fewest = n, from = a;
  }
  const int32_t b = most(0, from), e = least(lanes, from + wide);
  for (int32_t i = b; i < e; i++) {
    const int32_t l = z ? i : UP_ + i, late = least(LATE, ((lean < 0 ? e - 1 - i : i - b) * (lean < 0 ? -lean : lean)) >> 1);
    if (here) {
      const int32_t p = mid - way[z] * late;
      if (p >= 0 && p < far) plant(l, p, u, (next() * m) >> 16);
      continue;
    }
    if (!due[l]) wait_[l] = (uint8_t)late;
    due[l] = (uint8_t)least(4, due[l] + deep), kin[l] = (uint8_t)u;
  }
  if (!here) rest_[z] = ((REST + reach(u) * deep) * (192 + (next() >> 9))) >> 8;
}
static void step() {
  const int32_t full = (some[0] + some[1]) * FULL;
  tick_++;
  for (int32_t z = 0; z < 2; z++) {
    const int32_t now = room(z);
    if (!first && now > some[z]) more[z] += now - some[z];
    some[z] = now;
    if (more[z] >= MORE) more[z] -= MORE, send(z, true);  // when a knob asks for more they start where there is room
    rest_[z] -= busy * 3 < full * 2 ? 4 : busy * 4 > full * 5 ? 0 : 1;  // and when too few LEDs are lit, and not at all when there are too many
    if (rest_[z] <= 0) send(z, false);
    if (halt_[z]) { if (--halt_[z] == HALT >> 1) way[z] = -way[z]; }
    else if ((!z || way[1] < 0) && --turn_[z] <= 0) halt_[z] = HALT, turn_[z] = 300 + (next() >> 7);
  }
  for (int32_t y = 0; y < 2; y++) { const int32_t z = (y + tick_) & 1; for (int32_t l = z ? 0 : UP_, e = z ? UP_ : LANES; l < e; l++) lane(l); }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&crowdK, &reachK, &shareK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 || i == 2 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  if (first) { for (int32_t i = 0; i < 700 || (i < 1400 && busy < (some[0] + some[1]) * FULL); i++) step(); first = false; }
  if (input.btnPressed[0]) for (int32_t z = 0; z < 2; z++) if (!halt_[z]) halt_[z] = HALT;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 200000);
  while (us_ >= TICK) us_ -= TICK, step();
}

static void dye() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 112) * 8, 0, 256);
  for (int32_t i = 0; i < 512; i++) {
    const int32_t v = (i & 255) * 5, j = (i >> 8) * 18 + (v >> 8) * 3, g = v & 255;
    for (int32_t z = 0; z < 3; z++) {
      const auto at = [&](int32_t n) { return INK[n][j + z] * (256 - g) + INK[n][j + 3 + z] * g; };
      ink_[i][z] = (uint8_t)((at(l) * (256 - f) + at(l + 1) * f) >> 16);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit) lit = k_[3], dye();
  const int32_t f = (us_ * 256) / TICK;
  memset(lev, 0, sizeof lev);
  for (int32_t l = 0; l < LANES; l++) {
    const int32_t z = l < UP_ ? 1 : 0, far = z ? H_ : W_, d = way[z], h = halt_[z], face = h ? (h > HALT >> 1 ? 256 - (HALT - h) * 21 : 128 + ((HALT >> 1) - h) * 21) : 256;  // the light runs from one end of a line to the other as it turns
    for (int32_t i = home(l), end = i + n_[l]; i < end; i++) {
      const Line& r = line_[i];
      const int32_t a = r.at, n = r.len, seen = least(far, a + n) - most(0, a), top = BASE + (((255 - BASE) * least(r.heat, seen * 24)) >> 8), part = 65536 / n;
      for (int32_t c = -r.went; c < n; c++) {  // from its tail to its head
        const int32_t p = d > 0 ? a + c : a + n - 1 - c;
        if (p < 0 || p >= far) continue;
        const int32_t t = least(256, ((n - 1 - c) * part) >> 8), e = (t * face + (256 - t) * (256 - face)) >> 8;
        int32_t v = (top * (256 - ((e * FADE) >> 8))) >> 8;
        if (r.went && c == n - 1) v = (v * f) >> 8;
        if (c < 0) v = (v * (256 - f)) >> 8;
        const int32_t o = cell(l, p);
        if (v <= lev[o]) continue;
        lev[o] = (uint8_t)v;
        if (z) who[o >> 3] &= (uint8_t)~(1 << (o & 7)); else who[o >> 3] |= (uint8_t)(1 << (o & 7));
      }
    }
  }
  for (int32_t y = 0, i = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, i++) { const uint8_t* const c = ink_[lev[i] + (((who[i >> 3] >> (i & 7)) & 1) ? 0 : 256)]; PFCanvas::setPixel(x, y, c[0], c[1], c[2]); }
  PFCanvas::present();
}
}  // namespace RightOfWay
