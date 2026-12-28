// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Intermittency
// Author:  patternflow-lab
// Lineage: original, pattern round 750, sheet 752; the uneven cascade that hands the energy of a turbulent flow down from large eddies to small (L. F. Richardson, 1922; C. Meneveau and K. R. Sreenivasan's two unequal shares, 1987, both from memory)
// Twin:    incoming/pattern-study/patterns/intermittency.js (the JavaScript is the source of truth)
//
// The device's copy of Intermittency, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The cuts are made again every frame, a hundred and sixty pieces at
// most, and each of ten levels keeps its light in a row of 576 samples.
// An LED then reads two of those rows and the light once.
//
// Only the knobs are floats, and libm is never called. The rows take 11.3 KB,
// the light 4 KB, the pieces and one row of sums 11 KB, and nothing is
// allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Intermittency {
const char* NAME = "Intermittency";
const char* const KNOB_LABELS[4] = {"Spread", "Cuts", "Lean", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr uint8_t LIGHT[5][18] = {  // from the least light to the most
  {0, 0, 0, 26, 0, 64, 156, 0, 92, 70, 90, 230, 130, 218, 250, 214, 252, 196},
  {0, 0, 0, 30, 0, 50, 116, 0, 96, 0, 140, 170, 140, 232, 190, 255, 250, 214},
  {0, 0, 0, 6, 6, 60, 40, 20, 190, 150, 70, 240, 255, 160, 170, 255, 250, 226},
  {0, 0, 0, 34, 0, 56, 130, 0, 90, 244, 70, 30, 255, 196, 80, 255, 250, 215},
  {0, 0, 0, 14, 14, 20, 52, 52, 62, 112, 112, 124, 196, 196, 200, 255, 255, 250},
};
constexpr int32_t N_ = 576, HALF_ = 4608, ROWS_ = 10, MOST_ = 360, ABOVE_ = 3;  // samples across, four to an LED. Half of that in 64ths of an LED. How many levels are kept, how many pieces there may be, and how many cuts were made before the panel begins
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float spreadK = 0.0f, cutsK = 2.0f, leanK = 0.0f, lightK = 0.06f;  // where the Lab opens them

static uint32_t tint[1024];
static int16_t sin_[512];
static uint8_t log_[256];
static uint16_t row_[ROWS_][N_];
static int16_t lean_[MOST_], mid_[MOST_], open_[442];
static int32_t at_[MOST_ + 1], has_[MOST_], sum_[N_], glow_[N_], k_[4];
static uint32_t id_[MOST_], ms = 0;
static int32_t acc = 0, deep = 0, part = 0, stop_ = 0, mean_ = 0, hush = 9999, lit = -1, pieces = 0;
static bool first = true, over = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline uint32_t mix(uint32_t a, uint32_t b) {
  uint32_t h = ((a ^ 0x9e3779b9u) * 0x85ebca6bu) ^ ((b + 4660u) * 0xc2b2ae35u);
  h ^= h >> 15, h *= 0x2c1b3c6du, h ^= h >> 12, h *= 0x297a2d39u;
  return h ^ (h >> 15);
}
static inline int32_t sine(uint32_t a) { const uint32_t i = a >> 23; const int32_t v = sin_[i]; return v + (((sin_[(i + 1) & 511] - v) * (int32_t)((a >> 7) & 65535)) >> 16); }  // 2^32 is a turn, 16384 is one
static inline int32_t side(int32_t level) { return (int32_t)((mix((uint32_t)level >> 1, 77) ^ (uint32_t)level) & 1u); }  // the part the panel is opening into
static inline int32_t lg(uint32_t v) { const int32_t z = 31 - __builtin_clz(v); return (z << 8) + log_[(z > 8 ? v >> (z - 8) : v << (8 - z)) & 255]; }  // 256 to a doubling

void setup() {
  for (int32_t i = 0; i <= 128; i++) { const int32_t x = i << 7, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[256 - i] = (int16_t)v, sin_[256 + i] = sin_[(512 - i) & 511] = (int16_t)-v; }
  for (int32_t i = 0; i < 256; i++) { uint32_t v = (uint32_t)(256 + i) << 7; int32_t b = 0; for (int j = 0; j < 9; j++) { v = (v * v) >> 15, b <<= 1; if (v > 65535) v >>= 1, b |= 1; } log_[i] = (uint8_t)(((b + 1) >> 1) > 255 ? 255 : (b + 1) >> 1); }
  ms = 0, acc = part = mean_ = pieces = 0, stop_ = -75200, hush = 9999, lit = -1, first = true, over = false;
  deep = (int32_t)(esp_random() >> 12) + 16;
}

static inline int32_t under(int32_t level) { return (level - deep) * 256 - (part >> 8); }  // how far down a cut is, 256 to a level. The panel begins at 768
static int32_t swing(int32_t level, uint32_t id) {  // how unfair one cut is just now, out of 4096, and which part gains by it
  const uint32_t h = mix((uint32_t)(level * 31 + 5), id);
  const int32_t u = clip((sine(ms * (205000u + (h >> 20) * 50u) + h) * 29) >> 6, -4096, 4096);
  int32_t b = ((over ? -u : u) * 3480) >> 12;
  if (hush < 1600) b = (b * (256 - 2 * ease(clip((hush - (clip(under(level) - 512, 0, 8192) >> 3)) * 256 / 600, 0, 256)))) >> 8;  // a tap turns it over, the widest first
  return id == 1 && (b > 0) != (side(level) == 1) ? (b * clip((under(level) - 768) >> 1, 0, 256)) >> 8 : b;  // the part that is opened into may not be left in the dark
}
static inline int32_t gain(int32_t b, int32_t c, bool second) { const int32_t a = b < 0 ? -b : b; return 4096 - a + ((b > 0) == second && a ? a * 4096 / (second ? 4096 - c : c) : 0); }  // how much brighter or darker a part is than the whole was, 4096 to one
static inline int32_t aim() { return 392 + (((k_[1] < 512 ? 512 - k_[1] : 0) * 100) >> 8); }  // how light the panel is kept, and a little lighter when the sheets are wide

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&spreadK, &cutsK, &leanK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000, was = hush;
  acc -= d * 1000, ms += (uint32_t)d;
  if (!first) stop_ += (aim() - mean_) * d / 20;  // an eye getting used to it, in about a second
  hush = clip(hush + d, 0, 9999);
  if (was < 1600 && hush >= 1600) over = !over;
  if (input.btnPressed[0] && hush >= 1600) hush = 0;
  part += d * 20;
  if (part > 65535) {  // the widest sheet is long out of sight, and one part of it takes its place
    stop_ += (lg((uint32_t)gain(swing(deep, 1), 2048, side(deep) == 1)) - 3072) * 16;
    part -= 65536, deep++;
  }
}

static inline int32_t times(int32_t g, int32_t by) { const int32_t v = (((g >> 8) * by) >> 4) + (((g & 255) * by) >> 12); return v < 4194304 ? v : 4194304; }
static void weigh(int32_t level) {  // drop what is off the panel, and see how each piece is about to be cut
  int32_t n = 0;
  for (int32_t i = 0; i < pieces; i++) if (at_[i + 1] > -HALF_ && at_[i] < HALF_) { const int32_t next = at_[i + 1]; at_[n] = at_[i], id_[n] = id_[i], has_[n] = has_[i], at_[++n] = next; }
  pieces = n;
  for (int32_t i = 0; i < n; i++) {
    if (at_[i + 1] - at_[i] <= 96) { lean_[i] = mid_[i] = 0; continue; }  // a piece no wider than an LED and a half stays whole
    const uint32_t h = mix((uint32_t)(level * 7 + 3), id_[i]);
    const int32_t w = at_[i + 1] - at_[i] - 96;
    lean_[i] = (int16_t)((swing(level, id_[i]) * (w < 512 ? w : 512)) >> 9);  // the finest cuts are the fairest
    mid_[i] = (int16_t)(id_[i] == 1 ? 2048 : 1229 + (((int32_t)(h & 1023) * 1638) >> 10) + ((sine(ms * 273000u + h) * 245) >> 14));
  }
}
static void cut(int32_t level) {
  const int32_t n = pieces;
  int32_t more = 0;
  for (int32_t i = 0; i < n; i++) if (mid_[i]) more++;
  if (more > MOST_ - n) more = MOST_ - n;
  pieces = n + more, at_[pieces] = at_[n];
  for (int32_t i = n - 1, j = pieces - 1; j > i; i--, j--) {  // from the far end, so they can stay where they are
    const int32_t a = at_[i], w = at_[j + 1] - a, g = has_[i], b = lean_[i], c = mid_[i];
    const uint32_t me = id_[i];
    if (!c) { at_[j] = a, id_[j] = me, has_[j] = g; continue; }
    const int32_t p = me == 1 ? side(level) : 2;
    at_[j] = a + ((w * c) >> 12), id_[j] = p == 1 ? 1 : mix(me, (uint32_t)(level * 2 + 1)) | 2, has_[j] = times(g, gain(b, c, true)), j--;
    at_[j] = a, id_[j] = p == 0 ? 1 : mix(me, (uint32_t)(level * 2)) | 2, has_[j] = times(g, gain(b, c, false));
  }
}
static void keep(uint16_t* to) {  // one level along the cut. In each sample the light as doublings, and under it when the cut gets there, out of 32
  for (int32_t i = 0; i < N_; i++) sum_[i] = 0, to[i] = 0;
  for (int32_t i = 0; i < pieces; i++) {
    const int32_t a = clip(at_[i] + HALF_, 0, N_ * 16), b = clip(at_[i + 1] + HALF_, 0, N_ * 16), g = has_[i], j = a >> 4, e = b >> 4;
    if (a >= b) continue;
    if (mid_[i]) {  // it opens from its own line and reaches the sides last
      const int32_t w = at_[i + 1] - at_[i], l1 = (w * mid_[i]) >> 12, far = (w < 512 ? w : 512) * 3968, k1 = -far / l1, k2 = far / (w - l1), last = e < N_ ? e : N_ - 1;
      for (int32_t q = j, d = j * 16 + 8 - HALF_ - at_[i] - l1; q <= last; q++, d += 16) { const int32_t z = (d * (d < 0 ? k1 : k2)) >> 16; to[q] = (uint16_t)(z < 31 ? z : 31); }
    }
    if (j == e) { sum_[j] += g * (b - a); continue; }
    const int32_t w = (at_[i + 1] - at_[i]) >> 4, much = ((g >> 4) * ((lean_[i] * 5) >> 3)) >> 3, up = (much - (much >> 3)) / w;  // it crowds to the side it will go to before it is cut
    int32_t v = g * 16 + up * (j - ((at_[i] + HALF_) >> 4) - (w >> 1));
    sum_[j] += ((v > 0 ? v : 0) >> 4) * (16 - (a & 15));
    for (int32_t q = j + 1; q < e; q++) v += up, sum_[q] = v > 0 ? v : 0;
    if (b & 15) sum_[e] += ((v > 0 ? v : 0) >> 4) * (b & 15);
  }
  int32_t r = sum_[0];
  for (int32_t i = 0; i < N_; i++) r += (sum_[i] - r) >> 5, glow_[i] = r;
  r = sum_[N_ - 1];
  for (int32_t i = N_ - 1; i >= 0; i--) r += (sum_[i] - r) >> 5, glow_[i] = (glow_[i] + r) >> 1;  // a little of it spills over
  int32_t t = sum_[0] * 10 + sum_[1] * 3 + sum_[2] * 2 + sum_[3], ahead = sum_[1] + sum_[2] + sum_[3] + sum_[4], back = sum_[0] * 4;  // seven samples, the middle one the most
  for (int32_t i = 0; i < N_; i++) {
    to[i] |= (uint16_t)((lg((uint32_t)((t >> 2) + (((glow_[i] >> 3) * 13) >> 2)) | 1u) >> 2) << 5);
    const int32_t next = sum_[i + 1 < N_ ? i + 1 : N_ - 1];
    t += ahead - back, ahead += sum_[i + 5 < N_ ? i + 5 : N_ - 1] - next, back += next - sum_[i > 3 ? i - 3 : 0];
  }
}
static void light() {
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  int32_t ink[18];
  for (int32_t i = 0; i < 18; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t v = i * 2, w = 640 + (v - 640) * 580 / (v > 640 ? v - 160 : 480), q = (v < 640 ? v : w < 1023 ? w : 1023) * 5, j = (q >> 10) * 3, g = q & 1023;  // the brightest never quite burn out
    uint32_t c = 0;
    for (int32_t z = 2; z >= 0; z--) c = (c << 8) | (uint32_t)((ink[j + z] * (1024 - g) + ink[j + 3 + z] * g) >> 10);
    tint[i] = c;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit) lit = k_[3], light();
  const int32_t x4 = part >> 2, whole = ((65536 + ((x4 * (45613 + ((x4 * (14745 + ((x4 * 5178) >> 14))) >> 14))) >> 14)) * 5) >> 2;  // it doubles while one level goes by
  int32_t off = 0;
  for (int32_t j = 0; j < 16; j++) off = off * 2 + side(deep + j);
  const int32_t k2 = k_[2], turn = 5215 + ((k2 * (k2 < 0 ? 24420 + k2 * 31 : 6072)) >> 8) + ((sine(ms * 116000u) * 1043) >> 14), sn = sine((uint32_t)turn << 16), cs = sine((uint32_t)(turn + 16384) << 16);
  const int32_t f = k_[0] < 0 ? -k_[0] : k_[0], more = k_[1] > 512 ? k_[1] - 512 : 0, span = 768 + (((k_[1] - more) * 410) >> 8) + (more >> 1), by = span * 65536 / ((32 * (sn < 0 ? -sn : sn) + 64 * (cs < 0 ? -cs : cs)) >> 6);
  const int32_t quick = 65536 / (span >> 5);  // how sharp the opening edge is
  for (int32_t i = 0; i < 442; i++) open_[i] = (int16_t)ease(clip(((i - 186) * quick) >> 8, 0, 256));
  const int32_t ux = cs * 4, uy = -sn * 4, vx = (sn * by) >> 15, vy = (cs * by) >> 15, top = part + 32768 + (more * 192 > f * 288 ? more * 192 : f * 288), skip = top >> 16, v0 = top - skip * 65536 + span * 128 - ((63 * vx + 127 * vy) >> 1);
  const int32_t wide = 1030, near = 1054720 / (1024 - ((f * (1382 - ((f * 582) >> 8))) >> 8)), d0 = k_[0] < 0 ? near : wide, d1 = k_[0] > 0 ? near : wide;  // how large it is drawn at the start and at the end, 1024 to one
  const int32_t dx = vx * (d1 - d0) / span, dy = vy * (d1 - d0) / span, o0 = (d0 + d1) * 128 - ((63 * dx + 127 * dy) >> 1), u0 = -((63 * ux + 127 * uy) >> 1);
  pieces = 1, at_[0] = -(int32_t)(((int64_t)whole * off) >> 16), at_[1] = at_[0] + whole, id_[0] = 1, has_[0] = 16384;
  const int32_t below = ((v0 + (vx > 0 ? 63 * vx : 0) + (vy > 0 ? 127 * vy : 0)) >> 16) + 2, above = ABOVE_ + skip, deepest = above + (below < ROWS_ ? below : ROWS_);  // no further down than the panel shows
  for (int32_t l = 0; l < deepest; l++) { weigh(deep + l); if (l >= above) keep(row_[l - above]); cut(deep + l); }
  for (int go = first ? 7 : 1; go > 0; go--) {
    const int32_t stop = stop_ >> 4;
    int32_t all = 0;
    for (int32_t y = 0; y < H_; y++) {
      int32_t u = u0 + y * uy, w = v0 + y * vy, z = o0 + y * dy;
      int32_t from = 0, step = 0;  // where in a row an LED looks, in 256ths of a sample
      for (int32_t x = 0; x < W_; x++, w += vx, from += step) {
        if (!(x & 7)) {  // straight on for eight LEDs is near enough
          const int32_t o = z >> 8, o8 = (z + 8 * dx) >> 8;
          from = (u + o * 4608) * 16 / o, step = ((u + 8 * ux + o8 * 4608) * 16 / o8 - from) >> 3;
          u += 8 * ux, z += 8 * dx;
        }
        const int32_t v = w < 0 ? 0 : w, q = from >> 8;
        const uint16_t* const r = &row_[v >> 16][q];
        const int32_t a = (r[0] >> 5) << 2, e = open_[((v >> 8) & 255) + 186 - (r[0] & 31) * 6], t = clip(((a + (((((r[N_] >> 5) << 2) - a) * e) >> 8) + stop) * 190) >> 8, 0, 2047);
        all += t;
        if (go == 1) { const uint32_t c = tint[t >> 1]; PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16)); }
      }
    }
    mean_ = all >> 13;
    if (go > 1) stop_ += (aim() - mean_) * 22;  // the first look is already used to it
  }
  first = false;
  PFCanvas::present();
}
}  // namespace Intermittency
