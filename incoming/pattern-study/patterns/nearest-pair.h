// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Nearest Pair
// Author:  patternflow-lab
// Lineage: original, pattern round 781, sheet 783; joining the two nearest over and over is an old way to sort things into kinds (K. Florek and others, 1951; P. H. A. Sneath, 1957), and boxes in boxes round what is near is how a picture made by tracing rays finds what a ray can hit (S. Rubin and T. Whitted, 1980; B. Walter and others, 2008)
// Twin:    incoming/pattern-study/patterns/nearest-pair.js (the JavaScript is the source of truth)
//
// The device's copy of Nearest Pair, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Twenty-two dots make at most 21 boxes, and which two lie nearest is only
// asked again after a strike, a tap or a turn of K1 or K2. In every other frame
// the boxes there are take their edges from the dots in them. Each box is laid
// into one byte an LED, the last one made first, so that an LED is coloured
// once however many boxes it lies in.
//
// Only the knobs are floats, and libm is never called. The statics are 13 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NearestPair {
const char* NAME = "Nearest Pair";
const char* const KNOB_LABELS[4] = {"Ruler", "Join", "Fill", "Corner"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N = 22, MOST = 2 * N - 1, PUSHES = 3, ALL = (1 << N) - 1;  // the dots, the most boxes there can be with the dots counted, how many pushes there are, and every dot, a bit for each
constexpr int32_t SLICE = 4000, REST = 42;  // how often a dot can move on by one LED, in millionths of a second, and how many of those the boxes hold before a strike can take them apart again
constexpr int32_t VX[PUSHES] = {61, 104, 150}, VY[PUSHES] = {97, 83, 47}, LED = 250;  // how fast a dot with each push goes, LEDs a second, across and down, and what one LED comes to when that is added up once a slice
constexpr int32_t RULE[5] = {6, 150, 256, 430, 1024}, JOIN[4] = {3, 12, 18, 21};  // K1's, what one LED across counts, 256 for one, and the same read backwards for one down, and K2's, how many boxes there are
constexpr int32_t BAND[5] = {1, 4, 9, 13, 33}, OPEN = 9, CUT[5] = {0, 200, 320, 420, 512};  // K3's, how thick a box is from its edge inwards, where 33 is all of it, and what it is at the opening. And K4's, how far the corners are cut: at 256 they reach the dots, and from there on the straight sides go too
constexpr int32_t WIDE[27] = {0, 0, 0, 18, 0, 45, 36, 0, 90, 59, 0, 139, 83, 0, 188, 106, 2, 235, 134, 41, 242, 162, 81, 248, 190, 120, 255};  // from no light to all of it, for a box wider than it is tall
constexpr int32_t TALL[27] = {0, 0, 0, 16, 12, 0, 32, 23, 0, 60, 44, 0, 89, 66, 0, 118, 88, 1, 161, 129, 14, 205, 171, 27, 248, 212, 40};  // and for one that is taller
constexpr int32_t LOW_[4] = {-256, 0, -256, 26}, HIGH_[4] = {256, 768, 256, 256};  // the ends of the four knobs, 256 to one

float rulerK = 0.0f, joinK = 2.0f, fillK = 0.0f, cornerK = 0.1f;  // where the Lab opens them

static int32_t x_[N], y_[N], thrown[N], who[PUSHES], vx[PUSHES], vy[PUSHES], ax[PUSHES], ay[PUSHES], k_[4], box[MOST * 8], hue[MOST], lit[MOST], live[N], pair[MOST * 2], to_[MOST], has[MOST], fade[W_];
static int32_t made, cut, rest_, turn_, hold, across, down, loose, tick_, out_;
static uint32_t ink[512], dice;
static uint8_t on_[W_ * H_];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sign(int32_t a) { return a > 0 ? 1 : a < 0 ? -1 : 0; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at) {
  const int32_t i = least(M - 2, at >> 8);
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8);
}
static inline int32_t doublings(int32_t v) {  // how many times one has to be doubled to get there, 16 for one time
  const int32_t e = 31 - __builtin_clz((uint32_t)v);
  return e * 16 + (((v << 4) >> e) & 15);
}
static int32_t roll(uint32_t n) {
  dice ^= dice << 13, dice ^= dice >> 17, dice ^= dice << 5;
  return (int32_t)((dice >> 8) % n);
}
static int32_t met(int32_t i, int32_t x, int32_t y, int32_t n) {  // the dot that is there already
  for (int32_t j = 0; j < n; j++) if (j != i && size(x - x_[j]) < 3 && size(y - y_[j]) < 3) return j;
  return -1;
}
static inline bool edge(int32_t x, int32_t y) { return x < 1 || y < 1 || x > W_ - 2 || y > H_ - 2; }
static bool flung() {  // whether a tap still has a dot in the air
  for (int32_t i = 0; i < N; i++) if (thrown[i]) return true;
  return false;
}

void setup() {
  dice = esp_random() | 1u;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t j = (i >> 5) * 3, f = i & 31;
    uint32_t a = 0, b = 0;
    for (int32_t z = 0; z < 3; z++) a = a * 256 + (uint32_t)((WIDE[j + z] * (32 - f) + WIDE[j + 3 + z] * f) >> 5), b = b * 256 + (uint32_t)((TALL[j + z] * (32 - f) + TALL[j + 3 + z] * f) >> 5);
    ink[i] = a, ink[256 + i] = b;
  }
  for (int32_t d = 0; d < W_; d++) fade[d] = 150 + 1170 / (9 + 2 * d);  // the light in a box lies a little thicker along its edge
  for (int32_t i = 0; i < N; i++) for (int32_t g = 0; g < 60; g++) {
    x_[i] = 1 + roll(W_ - 2), y_[i] = 1 + roll(H_ - 2);
    if (met(i, x_[i], y_[i], i) < 0) break;
  }
  for (int32_t i = 0; i < N; i++) has[i] = 1 << i, thrown[i] = 0;
  for (int32_t m = 0; m < PUSHES; m++) {
    who[m] = m, ax[m] = 0, ay[m] = 0;
    vx[m] = roll(2) ? VX[m] : -VX[m];
    vy[m] = roll(2) ? VY[m] : -VY[m];
  }
  made = N, cut = ALL, rest_ = 0, turn_ = 0, hold = 0, across = 0, down = 0, loose = 0, tick_ = 0, out_ = 0;
}

static void push(int32_t m, int32_t dx, int32_t dy) {  // the dot that has the push goes on by one LED, or strikes another and stops
  const int32_t i = who[m], x = x_[i] + dx, y = y_[i] + dy;
  if (thrown[i]) return;
  if (edge(x, y)) { if (dx) vx[m] = -vx[m]; else vy[m] = -vy[m]; return; }
  const int32_t j = met(i, x, y, N);
  if (j < 0) { x_[i] = x, y_[i] = y; return; }
  for (int32_t q = 0; q < PUSHES; q++) if (who[q] == j) who[q] = i;
  who[m] = j, cut |= 1 << i | 1 << j;  // and at a strike the boxes these two are in come apart
  const int32_t off = dx ? y_[j] - y : x_[j] - x;  // struck off its middle, it flies off to that side
  if (off) { if (dx) vy[m] = sign(off) * size(vy[m]); else vx[m] = sign(off) * size(vx[m]); }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&rulerK, &joinK, &fillK, &cornerK};
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  if (input.btnPressed[0]) {
    out_ = out_ ? 0 : 1;
    for (int32_t i = 0; i < N; i++) {
      const int32_t u = 2 * x_[i] - W_ + 1, v = 2 * y_[i] - H_ + 1, way = 2 * size(u) > size(v) ? (u > 0 ? 1 : 3) : v > 0 ? 2 : 4;  // the edge it is nearest to
      thrown[i] = out_ ? way : ((way + 1) & 3) + 1;
    }
  }
  const int32_t a = pick(RULE, (k_[0] + 256) * 2), d = pick(RULE, (256 - k_[0]) * 2), n = N - pick(JOIN, k_[1]);
  if (a != across || n != loose) across = a, down = d, loose = n, turn_ = 1;
  tick_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; tick_ >= SLICE; tick_ -= SLICE) {
    if (rest_) rest_--;
    if (hold) hold--;
    for (int32_t i = 0; i < N; i++) if (thrown[i]) {
      const int32_t w = thrown[i], u = x_[i] + (w == 1 ? 1 : w == 3 ? -1 : 0), v = y_[i] + (w == 2 ? 1 : w == 4 ? -1 : 0);
      if (edge(u, v) || met(i, u, v, N) >= 0) { thrown[i] = 0; if (!flung()) cut = ALL; } else x_[i] = u, y_[i] = v;
    }
    for (int32_t m = 0; m < PUSHES; m++) {
      if ((ax[m] += size(vx[m])) >= LED) ax[m] -= LED, push(m, sign(vx[m]), 0);
      if ((ay[m] += size(vy[m])) >= LED) ay[m] -= LED, push(m, 0, sign(vy[m]));
    }
  }
}

static void span(int32_t n, int32_t a, int32_t b) {  // the box round two others
  int32_t *const o = box + n * 8, *const p = box + a * 8, *const q = box + b * 8;
  for (int32_t z = 0; z < 8; z += 2) o[z] = least(p[z], q[z]), o[z + 1] = most(p[z + 1], q[z + 1]);
}

static void join() {  // the boxes that came apart are gone, and of what is left the two nearest go into one box, until there are as many as K2 says
  const int32_t last = made, whole = least(256, size(k_[0]) * 2);  // near is how much lies between two, and towards the ends of K1 also how far it is round both
  int32_t left = 0, held = 0;  // how many lie loose, and the dots that are in a box already, from the last one made back
  made = N;
  for (int32_t i = N; i < last; i++) if (!(has[i] & cut)) {  // a box none of them is in stays as it is
    const int32_t n = to_[i] = made++, a = pair[i * 2], b = pair[i * 2 + 1];
    pair[n * 2] = a < N ? a : to_[a], pair[n * 2 + 1] = b < N ? b : to_[b], has[n] = has[i], span(n, pair[n * 2], pair[n * 2 + 1]);
  }
  for (int32_t i = made - 1; i >= 0; i--) if (!(held & has[i])) live[left++] = i, held |= has[i];
  cut = 0, turn_ = 0, rest_ = REST;
  for (; left > loose; left--) {
    int32_t best = 1 << 30, one = 0, two = 0;
    for (int32_t i = 1; i < left; i++) {
      const int32_t* const p = box + live[i] * 8;
      for (int32_t j = 0; j < i; j++) {
        const int32_t* const q = box + live[j] * 8;
        const int32_t x = most(p[0], q[0]) - least(p[1], q[1]) - 1, y = most(p[2], q[2]) - least(p[3], q[3]) - 1;
        const int32_t w = most(p[1], q[1]) - least(p[0], q[0]), h = most(p[3], q[3]) - least(p[2], q[2]);
        const int32_t far = across * (most(0, x) * 256 + w * whole) + down * (most(0, y) * 256 + h * whole);
        if (far < best) best = far, one = i, two = j;
      }
    }
    const int32_t n = made++, a = pair[n * 2] = live[one], b = pair[n * 2 + 1] = live[two];
    has[n] = has[a] | has[b], span(n, a, b), live[two] = n, live[one] = live[left - 1];
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t i = 0; i < N; i++) {  // a box is its left, right, top and bottom, and then the same along the two slants
    const int32_t x = x_[i], y = y_[i];
    int32_t* const o = box + i * 8;
    o[0] = x - 1, o[1] = x + 1, o[2] = y - 1, o[3] = y + 1, o[4] = x + y - 2, o[5] = x + y + 2, o[6] = x - y - 2, o[7] = x - y + 2;
  }
  if (turn_ && !hold) hold = REST, cut = ALL, rest_ = 0;
  if (cut && !rest_ && (turn_ || !flung())) join();
  else for (int32_t i = N; i < made; i++) span(i, pair[i * 2], pair[i * 2 + 1]);  // the boxes there are go along with what is in them
  const int32_t corner = pick(CUT, ((k_[3] - 26) * 1024) / 230), square = least(corner, 256), slant = most(0, corner - 256), hollow = pick(BAND, (k_[2] + 256) * 2), dim = 192 - most(0, k_[2] >> 2);
  memset(on_, 255, sizeof on_);
  for (int32_t i = made - 1; i >= 0; i--) {  // a box is always made after the ones inside it, so the last goes on first
    int32_t* const o = box + i * 8;
    const int32_t l = o[0], r = o[1], t = o[2], b = o[3], w = r - l + 1, h = b - t + 1, thick = i < N ? W_ : hollow, deep = (thick * 362) >> 8, bar = least(thick, OPEN);
    int32_t p = o[4], q = o[5], u = o[6], v = o[7];
    lit[i] = clip(255 - (((doublings(2 * bar < least(w, h) ? 2 * bar * (w + h - 2 * bar) : w * h) - 50) * dim) >> 8), 44, 255);  // the more LEDs a box lights, the dimmer they are, and past the opening K3 only adds light
    hue[i] = w >= h ? 0 : 256;
    const int32_t x0 = l + (((((p + u) >> 1) - l) * slant) >> 8), x1 = r + (((((q + v + 1) >> 1) - r) * slant) >> 8), y0 = t + (((((p - v) >> 1) - t) * slant) >> 8), y1 = b + (((((q - u + 1) >> 1) - b) * slant) >> 8);
    p = l + t + (((p - l - t) * square) >> 8), q = r + b - (((r + b - q) * square) >> 8), u = l - b + (((u - l + b) * square) >> 8), v = r - t - (((r - t - v) * square) >> 8);
    o[0] = x0, o[1] = x1, o[2] = y0, o[3] = y1, o[4] = p, o[5] = q, o[6] = u, o[7] = v;
    for (int32_t y = most(0, y0), end = least(H_ - 1, y1); y <= end; y++) {
      const int32_t from = most(most(0, x0), most(p - y, u + y)), to = least(least(W_ - 1, x1), least(q - y, v + y));
      if (from > to) continue;
      int32_t a = to + 1, z = to;
      if (y - y0 >= thick && y1 - y >= thick) {
        const int32_t c = most(most(from, x0 + thick), most(p + deep - y, u + deep + y)), e = least(least(to, x1 - thick), least(q - deep - y, v - deep + y));
        if (c <= e) a = c, z = e;
      }
      uint8_t* const row = on_ + y * W_;
      if (from < a) memset(row + from, (int)i, (size_t)(a - from));
      if (z < to) memset(row + z + 1, (int)i, (size_t)(to - z));
    }
  }
  const uint8_t* at = on_;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++) {
    const int32_t i = *at++;
    uint32_t c = 0;
    if (i < N) c = 0xffffffu;
    else if (i != 255) {  // how far in from the edge
      const int32_t* const o = box + i * 8;
      const int32_t e = least(least(x + y - o[4], o[5] - x - y), least(x - y - o[6], o[7] - x + y));
      const int32_t d = most(0, least(least(least(x - o[0], o[1] - x), least(y - o[2], o[3] - y)), (e * 181) >> 8));
      c = ink[hue[i] + least(255, (lit[i] * fade[d]) >> 8)];
    }
    PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
  }
  PFCanvas::present();
}
}  // namespace NearestPair
