// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: No Strings Attached
// Author:  patternflow-lab
// Lineage: The striped supergraphics painted on 1970s walls, with d'Alembert's two travelling waves kept in one ring of samples for each string, as in the digital waveguides of computer music. Pattern round 736
// Twin:    incoming/pattern-study/patterns/no-strings-attached.js (the JavaScript is the source of truth)
//
// The device's copy of No Strings Attached, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Sixty times a second each string, ten at most, smooths its ring of
// 128 samples: three reads and two multiplies a sample. While hands hold it,
// where it bends is worked out as well, two divides a bend. A frame reads every
// string at 65 places, four reads each. A row then finds where each string
// crosses it, one multiply, or two where the string is held, and lays the
// colours side by side: LEDs inside a colour are three adds, the one or two at
// an edge are shared by how much of them each colour covers. A row where an edge
// lies nearly flat does this twice or four times. Nothing is a float but the
// knobs, nothing calls libm, and nothing is allocated after setup(). PFMem gives
// 8 KB for the rings and the places.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace NoStringsAttached {
const char* NAME = "No Strings Attached";
const char* const KNOB_LABELS[4] = {"Hands", "Strings", "Pull", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MOST = 10, N_ = 64, RING = 128;  // a tick is in microseconds, 60 a second. A string is 64 steps long and its ring goes there and back
constexpr int32_t PULL = 36, HOLD_ = 72;  // ticks: the hands come, they work the strings, and then they let go
constexpr uint32_t INK[4][8] = {  // from dark to light, so that a string swinging past an LED is one change up and one down however many colours it brings along
  {0x101848, 0x1430b8, 0x2890f4, 0xff4830, 0xff789c, 0xffb048, 0xffe880, 0xfffae8},
  {0x240c50, 0x5c20b8, 0x9048f0, 0xf84070, 0xff9048, 0x70e0c8, 0xf4f0a0, 0xffffff},
  {0x30102c, 0x901440, 0xe82838, 0xff7030, 0x60c8d8, 0xffc858, 0xffe8b0, 0xfffaf0},
  {0x0a2c30, 0x005c58, 0x08845c, 0xff5a48, 0xffa070, 0xffd45c, 0xffeea8, 0xf8ffff},
};
constexpr int32_t FROM[4] = {22, 20, 5, 16}, TO[4] = {10, 9, 20, 9};  // how far apart the hands are when they have come and when they let go, turn by turn, steps of the string

float handsK = 0.0f, stringsK = 2.0f, pullK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static int32_t* ring = nullptr;  // MOST rings one after another
static int32_t* x_ = nullptr;    // and MOST strings of 65 places
static int32_t k_[4], want[4], y_[6], way[6], p_[6], knots[MOST], ky[MOST * 6], kx[MOST * 6], ks[MOST * 6], at_[MOST];
static bool holds[6], on_[MOST];
static int32_t acc = 0, t_ = 0, longer = 0, hands = 0, handful = 0;
static uint32_t seed = 0, turn = 0;
static bool first = true, quick = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  uint32_t v = 0;
  for (int32_t s = 16; s >= 0; s -= 8) v = (v << 8) | (uint32_t)mix((a >> s) & 255, (b >> s) & 255, t);
  return v;
}
static uint32_t tint(int32_t s, int32_t c, int32_t f) { return blend(INK[s][c], INK[s + 1][c], clip((f - 194 + c * 20) * 32, 0, 256)); }  // one stripe changes after another, the lightest first, so there is no muddy half way
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

static inline int32_t many() { return 256 + k_[1] * 3; }  // how many strings, 256ths, so that a new one slides in from the side
static inline int32_t count() { return (many() + 255) >> 8; }
static inline int32_t rest(int32_t i) { return (W_ * 65536 * (i + 1)) / (many() + 256); }  // where string i hangs, 256ths of an LED

static void place() {  // where the hands are along the strings, 256ths of a step
  const int32_t k = k_[0], r = k < 0 ? 512 + k : 512 + k * 2, m = (r + 255) >> 8, w = (int32_t)(turn & 3u);  // r is how many hands there are, 256ths: the last of them is as strong as what is left over
  const uint32_t h = hash(seed + turn);
  const int32_t u = t_ < PULL ? 0 : imin(256, ((t_ - PULL) * 256) / HOLD_), e = (u * u * (768 - 2 * u)) >> 16;  // they work their way along while they hold
  const int32_t three = clip(r - 512, 0, 256), from = mix(FROM[w] * 256, imin(FROM[w], 15) * 256, three), to = mix(TO[w] * 256, clip(TO[w], 8, 13) * 256, three), near_ = mix(from, to, e), gap = mix(near_, mix(6144 + ((near_ * 3) >> 2), (near_ * 21) >> 4, three), imax(0, k_[2]));
  const int32_t mid = (28 + (int32_t)(h & 7u)) * 256 + mix((w & 1 ? 14 : -14) * (e - 128), ((int32_t)((h >> 9) & 7u) - 4) * e, imin(256, r - 256));
  hands = m, handful = r, longer = 60 + (int32_t)((h >> 5) & 31u);
  for (int32_t i = 0; i < m; i++) way[i + 1] = (i + (int32_t)((turn >> 1) & 1u)) & 1, y_[i + 1] = clip(mid + (((i * 512 + 256 - r) * (gap >> 4)) >> 5), (4 + i * 3) * 256, (60 - (m - 1 - i) * 3) * 256);
}
static void begin(bool q) { quick = q, turn++, t_ = 0, place(); }
static void drag(int32_t i, int32_t reach) {  // a taut string goes straight from hand to hand, and a hand holds it only once it has got that far
  const int32_t m = hands, X = rest(i), o = i * 6;
  y_[0] = 0, y_[m + 1] = N_ * 256, p_[0] = p_[m + 1] = X, holds[0] = holds[m + 1] = true;
  for (int32_t f = 1; f <= m; f++) holds[f] = false;
  for (int32_t pass = 0; pass < m; pass++) for (int32_t f = 1; f <= m; f++) if (!holds[f]) {
    int32_t a = f - 1, b = f + 1;
    while (!holds[a]) a--;
    while (!holds[b]) b++;
    const int32_t v = p_[a] + ((p_[b] - p_[a]) * ((y_[f] - y_[a]) >> 4)) / ((y_[b] - y_[a]) >> 4), own = f < m ? reach : (reach * (handful - m * 256 + 256)) >> 8, to = way[f] ? own : W_ * 256 - own;
    if (way[f] ? v < to : v > to) holds[f] = true, p_[f] = to;
  }
  int32_t c = 0;
  for (int32_t a = 0, f = 1; f <= m + 1; f++) if (holds[f]) ky[o + c] = y_[a], kx[o + c] = p_[a] - X, ks[o + c] = ((p_[f] - p_[a]) * 256) / (y_[f] - y_[a]), a = f, c++;
  knots[i] = c, on_[i] = c > 1;
}
static inline int32_t pulled(int32_t i, int32_t q) {  // how far aside string i is held q along it
  int32_t c = i * 6;
  for (const int32_t end = c + knots[i] - 1; c < end && ky[c + 1] <= q;) c++;
  return kx[c] + ((ks[c] * (q - ky[c])) >> 8);
}

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  t_ += quick && t_ < PULL + HOLD_ ? 4 : 1;
  if (abs(want[0] - k_[0]) + abs(want[2] - k_[2]) > 3) {  // a hand on the first or the third knob is a hand on the strings
    if (t_ > PULL + HOLD_ + 60) begin(true);
    if (t_ < PULL + HOLD_) t_ = imin(t_, PULL);
  }
  if (t_ < PULL + HOLD_) place();
  const int32_t n = count(), m = hands, u = imin(256, (t_ * 256) / PULL), e = 256 - (((256 - u) * (256 - u)) >> 8);
  const int32_t reach = ((8192 + (k_[2] < 0 ? mix(6200, 1200, -k_[2]) : mix(6200, 7300, k_[2]))) * e) >> 8;  // how far across the hands are, 256ths of an LED
  const int32_t go = handful > 768 ? mix(260, 190, handful - 768) : mix(mix(430, 340, imax(0, k_[2])), 260, imax(0, handful - 512)), more = m > 2 ? 30 : 50, melt = m > 1 ? m * 2 - 3 : 1;  // the more bends there are on a string the slower they run and the sooner they round off, or the panel would flash
  for (int32_t i = 0; i < n; i++) {
    const int32_t a = at_[i] >> 8;
    int32_t* const r = ring + i * RING;
    if (t_ < PULL + HOLD_) drag(i, reach);
    else if (on_[i]) {  // let go: half of the bend sets off each way, which on the ring is the same bend twice, once upside down
      for (int32_t j = 1; j < N_; j++) { const int32_t d = pulled(i, j * 256) >> 1; r[(a + j) & 127] += d, r[(a - j) & 127] -= d; }
      on_[i] = false;
    }
    const int32_t keep = on_[i] ? 880 : 1015, stay = 256 - 2 * melt, start = r[0];
    for (int32_t j = 0, was = r[127]; j < RING; j++) {  // the ring loses its corners first and its height later
      const int32_t c = r[j];
      r[j] = (((c * stay + (was + (j < 127 ? r[j + 1] : start)) * melt) >> 6) * keep) >> 12, was = c;
    }
    at_[i] = (at_[i] + go + (i * more) / imax(7, n)) & (RING * 256 - 1);
  }
  if (t_ > PULL + HOLD_ + longer) begin(false);
}

void setup() {
  if (!ring) ring = (int32_t*)PFMem::alloc(MOST * RING * sizeof(int32_t));
  if (!x_) x_ = (int32_t*)PFMem::alloc(MOST * (N_ + 1) * sizeof(int32_t));
  if (!ring || !x_) return;
  for (int32_t i = 0; i < MOST * RING; i++) ring[i] = 0;
  for (int32_t i = 0; i < MOST; i++) knots[i] = 0, at_[i] = 0, on_[i] = false;
  first = true, quick = false, acc = 0, t_ = 0, longer = 0, hands = 0, handful = 0, turn = 0;
}

void update(float dt, const InputFrame& input) {
  if (!ring || !x_) return;
  static float* const knob[4] = {&handsK, &stringsK, &pullK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    seed = esp_random(), begin(false), t_ = 12;  // it opens with the hands already on their way
  }
  if (input.btnPressed[0]) {  // strings that are held fly at once, and strings that are flying are caught and let go again, once they have had a second
    if (t_ >= PULL && t_ < PULL + HOLD_) t_ = PULL + HOLD_ - 1;
    else if (t_ < PULL) quick = true;
    else if (t_ > PULL + HOLD_ + 60) begin(true);
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (!ring || !x_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = count(), t = imin(767, (imax(0, k_[3] - 16) * 16) / 5), s = t >> 8, f = t & 255;
  uint8_t cr[MOST + 1], cg[MOST + 1], cb[MOST + 1];
  for (int32_t i = 0; i <= n; i++) {
    const int32_t u = imin(1792, (i * 458752) / many()), c = (u + 128) >> 8;
    const uint32_t v = blend(tint(s, c, f), 0xffffff, (imax(0, u - c * 256) * clip(many() - 1792, 0, 256)) >> 8);  // the nearest colour as it is, and past seven strings the second of two alike is paler
    cr[i] = (uint8_t)(v >> 16), cg[i] = (uint8_t)(v >> 8), cb[i] = (uint8_t)v;
  }
  for (int32_t i = 0; i < n; i++) {  // the wave going down and the one coming up are both on the ring, read from the same place in opposite directions
    const int32_t* const r = ring + i * RING;
    const int32_t a = at_[i] >> 8, w = at_[i] & 255, X = rest(i);
    int32_t* const x = x_ + i * (N_ + 1);
    for (int32_t j = 0; j <= N_; j++) {
      const int32_t g = r[(a + j) & 127], l = r[(a - j) & 127];
      x[j] = X + (g + (((r[(a + j + 1) & 127] - g) * w) >> 8)) - (l + (((r[(a - j + 1) & 127] - l) * w) >> 8));
    }
  }
  int32_t edge[MOST + 2];
  edge[0] = 0, edge[n + 1] = W_ * 16;
  for (int32_t y = 0; y < H_; y++) {  // the strings are tied six LEDs off the panel at both ends, so 140 LEDs are 64 steps
    const int32_t mid = (y * 16 + 104) / 35;
    int32_t lean = 0;
    for (int32_t i = 0; i < n; i++) {
      const int32_t* const x = x_ + i * (N_ + 1) + mid;
      lean = imax(lean, abs(x[1] - x[0] + (on_[i] ? pulled(i, mid * 256 + 256) - pulled(i, mid * 256) : 0)));
    }
    const int32_t cuts = lean > 1200 ? 4 : lean > 400 ? 2 : 1, part = 4 / cuts;  // where an edge lies nearly flat a row is drawn in two or four slices
    int32_t R[W_] = {0}, G[W_] = {0}, B[W_] = {0};
    for (int32_t z = 0; z < cuts; z++) {
      const int32_t q = ((y * 8 + 48 + (2 * z + 1) * part) * 512) / 35, w = q & 255;
      for (int32_t i = 0; i < n; i++) {
        const int32_t* const x = x_ + i * (N_ + 1) + (q >> 8);
        edge[i + 1] = clip((x[0] + (((x[1] - x[0]) * w) >> 8) + (on_[i] ? pulled(i, q) : 0)) >> 4, 0, W_ * 16);
      }
      for (int32_t i = n; i > 0; i--) if (edge[i] > edge[i + 1]) edge[i] = edge[i + 1];  // the lighter colour lies on top
      for (int32_t i = 0; i <= n; i++) {
        const int32_t a = edge[i], b = edge[i + 1], r = cr[i], g = cg[i], l = cb[i];
        for (int32_t v = a >> 4; v * 16 < b; v++) {
          const int32_t o = (imin(b, v * 16 + 16) - imax(a, v * 16)) * part;
          R[v] += r * o, G[v] += g * o, B[v] += l * o;
        }
      }
    }
    for (int32_t v = 0; v < W_; v++) PFCanvas::setPixel(v, y, (uint8_t)(R[v] >> 6), (uint8_t)(G[v] >> 6), (uint8_t)(B[v] >> 6));
  }
  PFCanvas::present();
}
}  // namespace NoStringsAttached
