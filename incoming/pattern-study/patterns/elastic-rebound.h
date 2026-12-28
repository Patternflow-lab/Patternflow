// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Elastic Rebound
// Author:  patternflow-lab
// Lineage: original, pattern round 759, sheet 761; elastic rebound (H. F. Reid, 1910) and the bend beside a locked fault (J. C. Savage and R. O. Burford, 1973), both from memory
// Twin:    incoming/pattern-study/patterns/elastic-rebound.js (the JavaScript is the source of truth)
//
// The device's copy of Elastic Rebound, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. There is no state to an LED. Each one asks each of the three cuts how
// far away it is and looks up the rest, and for up to four seconds after a cut
// lets go it asks that one how long ago the break came past as well. The bend
// is worked out again only while K1 turns.
//
// Only the knobs are floats, and libm is never called. The tables are 23 KB
// with the layers and the two dyes in them, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ElasticRebound {
const char* NAME = "Elastic Rebound";
const char* const KNOB_LABELS[4] = {"Hold", "Bands", "Lay", "Dye"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, F_ = 3, FAR_ = 1280, LONG_ = 1024, FAST = 35800;  // distances are in eighths of an LED, and what happens after a break is kept every four thousandths of a second
constexpr int32_t ONE = 1 << 20, TAP = 600000, RATE = 155, REST = 900, NEXT = 560;  // a load of one is eighteen LEDs of push on either side, more or less with K1
constexpr int32_t CUT[F_][3] = {  // which way each one runs, out of 65536 for all the way round, and where the middle of it is
  {-10950, 30, 66}, {4600, 32, 20}, {-8200, 40, 112},
};
constexpr int32_t WIDTH_[5] = {504, 936, 1638, 2520, 3600};  // the layers go by 65536 to about five of them, and this is how much of that an LED is
constexpr int32_t WRAP = 262143, BED = 2048;  // and come round again after twenty
constexpr uint8_t DYE[5][2][21] = {  // for each, seven steps from still to breaking for the one layer and for the next
  {{0, 4, 16, 0, 20, 66, 0, 60, 160, 0, 130, 230, 60, 206, 255, 176, 240, 255, 255, 255, 255}, {4, 0, 18, 20, 6, 80, 40, 40, 180, 30, 110, 240, 90, 190, 255, 190, 236, 255, 255, 255, 255}},
  {{4, 0, 14, 22, 6, 66, 74, 20, 146, 158, 40, 170, 226, 90, 164, 248, 180, 184, 255, 248, 240}, {2, 2, 16, 8, 18, 72, 34, 36, 160, 110, 48, 186, 206, 100, 190, 246, 186, 204, 255, 248, 244}},
  {{4, 6, 12, 26, 32, 46, 76, 88, 112, 140, 152, 172, 200, 208, 220, 238, 240, 242, 255, 255, 255}, {0, 4, 16, 0, 22, 60, 20, 66, 130, 70, 136, 200, 150, 200, 240, 220, 240, 255, 255, 255, 255}},
  {{0, 8, 12, 6, 38, 44, 14, 92, 92, 50, 156, 124, 150, 214, 140, 232, 240, 170, 255, 255, 240}, {0, 6, 16, 4, 28, 58, 8, 76, 112, 30, 142, 146, 116, 208, 164, 220, 240, 186, 255, 255, 240}},
  {{10, 7, 0, 46, 32, 4, 118, 82, 14, 200, 146, 34, 246, 198, 80, 255, 232, 154, 255, 252, 234}, {8, 7, 4, 40, 32, 14, 112, 86, 32, 188, 150, 60, 238, 204, 112, 252, 234, 176, 255, 252, 236}},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float holdK = 0.0f, bandsK = 2.0f, layK = 0.0f, dyeK = 0.06f;  // where the Lab opens them

struct Cut {
  int32_t load, most, past, go, wait, from, over, slow;
  uint32_t sway, slip;
};
struct Line { int32_t tx, ty, y, load, all, bent, past, go, from, lamp; };
static Cut cut[F_];
static int16_t sine[257], bed[BED], near_[FAR_], bend[FAR_], fade[LONG_], calm[LONG_ + 1], beat[LONG_ + 1];
static uint8_t ink[2][1024][3];
static uint32_t dice = 0;
static int32_t k_[4], lit_ = -1, held = -999, us = 0, flow = 0, owe = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t draw16() { dice = dice * 1664525u + 1013904223u; return (int32_t)(dice >> 16); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one

void setup() {
  dice = esp_random();
  int32_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 257; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int32_t u = (int32_t)(((int64_t)x * 16772163 - (int64_t)y * 411733) >> 24);
    y = (int32_t)(((int64_t)y * 16772163 + (int64_t)x * 411733) >> 24), x = u;
  }
  for (int32_t i = 0, n = 0, q = draw16() >> 6; i < BED; n++, q = (q + 633) & 1023) {  // layers of every brightness in turn, no two alike side by side, and the brighter the thinner. 1024 on top of it for every other one
    int32_t t = 34 + (((draw16() >> 6) * (270 - (q >> 2))) >> 10);
    if (BED - i - t < 34) t = BED - i;
    for (int32_t j = 0; j < t; j++, i++) bed[i] = (int16_t)((n & 1) * 1024 + 250 + ((q * 5 + ((q * q) >> 10) * 5) >> 4));
  }
  int32_t b = 16777216;
  for (int32_t i = 0; i < LONG_; i++) fade[i] = (int16_t)(b >> 12), b = (int32_t)(((int64_t)b * 65210) >> 16);
  x = 268435456, y = 0, b = 16777216, calm[0] = 4096, beat[0] = 0;
  for (int32_t i = 0; i < LONG_; i++) {  // it springs back past where it will stay, and settles
    calm[i + 1] = (int16_t)(x >> 16), beat[i + 1] = (int16_t)(((b >> 12) * (i < 7 ? i + 1 : 8)) >> 3);
    const int32_t u = (int32_t)(((int64_t)x * 63963 - (int64_t)y * 1535) >> 16);
    y = (int32_t)(((int64_t)y * 63963 + (int64_t)x * 1535) >> 16), x = u, b = (int32_t)(((int64_t)b * 64880) >> 16);
  }
  for (int32_t i = 0; i < F_; i++) {
    Cut& c = cut[i];
    c.sway = (uint32_t)draw16() << 16, c.slip = (uint32_t)draw16() << 16, c.slow = 36000 + (draw16() >> 2), c.past = draw16() * 4;
    c.load = draw16() * 6 + 480000, c.go = -1, c.most = ONE + draw16() * 6, c.wait = c.from = 0;
  }
  us = flow = owe = 0, lit_ = -1, held = -999, first = true;
}

static inline int32_t up() { return k_[0] < 0 ? 0 : k_[0]; }
static inline int32_t limit(const Cut& c) { const int32_t k = k_[0]; return c.most / 256 * (256 + (k < 0 ? (k * 170) >> 8 : k >> 2)); }
static inline int32_t turn(int32_t i) { return CUT[i][0] + ((wave((int32_t)(cut[i].sway >> 16)) * 3300) >> 14); }  // the cuts themselves turn a little, back and forth, in a minute and a half
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static void snap(int32_t i) {  // it lets go somewhere along its length, and is over a while after the break has come to the last corner
  Cut& c = cut[i];
  c.go = 0, c.wait = 0, c.from = draw16() % 640 - 320, c.over = 0;
  const int32_t a = turn(i), tx = wave(a + 16384), ty = wave(a);
  for (int32_t n = 0; n < 4; n++) {
    const int32_t x = (n & 1) * 63 - CUT[i][1], y = (n >> 1) * 127 - CUT[i][2] - (wave((int32_t)(c.slip >> 16)) * 14 >> 14);
    const int32_t at = REST + up() * 2 + size(((x * tx + y * ty) >> 11) - c.from) + ((size(y * tx - x * ty) >> 11) * 11 >> 3);
    if (at > c.over) c.over = at;
  }
}
static void set(int32_t i) {  // and sets off those that hold enough, one after another
  const int32_t k = k_[0], need = 400 - (k < 0 ? k * 6 : k), gap = NEXT + up();
  snap(i);
  for (int32_t n = 1, at = gap; n < F_; n++) {
    Cut& c = cut[(i + n) % F_];
    if (c.go >= 0 || c.wait || (c.load >> 10) * 1024 < (limit(c) >> 10) * need) continue;
    c.wait = at, at += gap;
  }
}
static inline int32_t push(int32_t i, int32_t k, int32_t lay) { return (least(FAST - k * 6 + up() * 48, (18 + ((k_[0] * (k_[0] < 0 ? 6 : 10)) >> 8)) * k) * (wave(turn(i) + 16384 - lay) >> 2)) >> 12; }  // how far a load of one carries the layers along the cut, 65536 for about five of them, and fewer of the fine ones, so that they do not flicker as they go by
static inline int32_t wide() { const int32_t g = k_[1] >> 8 > 3 ? 3 : k_[1] >> 8; return WIDTH_[g] + (((WIDTH_[g + 1] - WIDTH_[g]) * (k_[1] - g * 256)) >> 8); }
static inline int32_t lie() { return 22200 + k_[2] * 64; }

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&holdK, &bandsK, &layK, &dyeK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = us / 1000;
  us -= d * 1000, flow = (flow + d * 2) & WRAP;
  if (first) first = false, cut[0].load = limit(cut[0]) - RATE * 400;
  if (input.btnPressed[0]) {  // the one that holds the most of those that are still
    int32_t j = -1;
    for (int32_t i = 0; i < F_; i++) if (cut[i].go < 0 && (j < 0 || cut[i].load > cut[j].load)) j = i;
    if (j < 0) owe = 1;  // with all of them going, the first to be done goes again
    else cut[j].load = cut[j].load < TAP ? TAP : cut[j].load, set(j);
  }
  for (int32_t i = 0; i < F_; i++) {
    Cut& c = cut[i];
    c.sway += (uint32_t)(d * c.slow), c.slip += (uint32_t)(d * (c.slow + 9000));
    if (c.go < 0) {
      c.load += d * (RATE + (up() * 48 >> 8));
      if (c.wait) { if ((c.wait -= d) <= 0) snap(i); }
      else if (c.load > limit(c)) set(i);
    } else if ((c.go += d) >= c.over) {  // what has moved stays where it is
      c.past = (c.past + (((c.load >> 8) * push(i, wide(), lie())) >> 12)) & WRAP;
      c.go = -1, c.load = 0, c.most = ONE + draw16() * 6;
      if (owe) owe = 0, c.load = TAP, set(i);
    }
  }
}

static void light() {
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  for (int32_t p = 0; p < 2; p++) {
    int32_t one[21];
    for (int32_t i = 0; i < 21; i++) one[i] = (DYE[l][p][i] * (256 - f) + DYE[l + 1][p][i] * f) >> 8;
    for (int32_t i = 0; i < 1024; i++) {
      const int32_t j = i / 171, h = (i - j * 171) * 256 / 171;
      for (int32_t z = 0; z < 3; z++) ink[p][i][z] = (uint8_t)((one[j * 3 + z] * (256 - h) + one[j * 3 + 3 + z] * h) >> 8);
    }
  }
}
static void hold() {  // how far to either side of a cut the bands bend
  const int32_t k = held = k_[0], wide = 112 + ((k * (k < 0 ? 72 : 64)) >> 8), sq = wide * wide;
  for (int32_t i = 0, sum = 0; i < FAR_; i++) near_[i] = (int16_t)(4096 * sq / (sq + i * i)), bend[i] = (int16_t)(sum * 163 / (wide * 256)), sum += near_[i];
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit_) lit_ = k_[3], light();
  if (k_[0] != held) hold();
  const int32_t k = wide(), lay = lie(), cx = (k * wave(lay + 16384)) >> 14, cy = (k * wave(lay)) >> 14, grip = k_[0] < 0 ? 4096 + k_[0] * 14 : 4096, pace = 256 - (up() * 104 >> 8), hot = k_[0] < 0 ? 9 - (k_[0] * 7 >> 8) : 9 - (k_[0] * 3 >> 8);  // the further they bend, the slower they spring back
  Line line[F_];
  for (int32_t i = 0; i < F_; i++) {
    const Cut& c = cut[i];
    Line& l = line[i];
    const int32_t a = turn(i);
    l.tx = wave(a + 16384), l.ty = wave(a), l.y = CUT[i][2] * 256 + ((wave((int32_t)(c.slip >> 16)) * 14) >> 6), l.load = c.load >> 8, l.all = (l.load * push(i, k, lay)) >> 12, l.bent = (l.all * (grip >> 4)) >> 8, l.past = c.past, l.go = c.go, l.from = c.from, l.lamp = c.go < 0 ? 0 : (l.load * fade[c.go >> 2]) >> 12;
  }
  for (int32_t y = 0; y < H_; y++) {
    int32_t ph[W_], warm[W_], hit[W_], base = (y - 64) * cy - 32 * cx + flow;
    for (int32_t x = 0; x < W_; x++, base += cx) ph[x] = base, warm[x] = hit[x] = 0;
    for (int32_t i = 0; i < F_; i++) {
      const Line l = line[i];
      const int32_t a = -CUT[i][1] * 256, b = y * 256 - l.y;
      int32_t u = ((b * l.tx) >> 8) - ((a * l.ty) >> 8), v = ((a * l.tx) >> 8) + ((b * l.ty) >> 8);
      for (int32_t x = 0; x < W_;) {  // a row crosses a cut once, so it goes in two runs. No LED is as far from a cut as the tables go
        const bool side = u < 0;
        int32_t end = W_, d = side ? -u : u, go = side ? l.ty : -l.ty;
        if (go < 0) { const int32_t n = (side ? d - 1 : d) / -go + 1; if (x + n < W_) end = x + n; }
        const int32_t from = x, own = side ? l.bent - l.past - l.all : l.past + l.all - l.bent, bent = side ? -l.bent : l.bent, load = l.load;
        if (l.go < 0) for (; x < end; x++, d += go) {
          const int32_t n = d >> 11;
          ph[x] += own + ((bend[n] * bent) >> 12), warm[x] += (near_[n] * load) >> 12;
        } else for (int32_t w = v; x < end; x++, d += go, w += l.tx) {
          const int32_t n = d >> 11, along = (w >> 11) - l.from, t = l.go * 8 - (along < 0 ? -along : along) * 8 - n * 11;
          const int32_t z = t < 0 ? 0 : (t * pace >> 13) + 1, still = calm[z];  // before the break has come by there is nothing yet
          ph[x] += own + bent + (((((bend[n] * bent) >> 12) - bent) * still) >> 12), warm[x] += (((near_[n] * load) >> 12) * still) >> 12, hit[x] += (beat[z] * l.lamp) >> 12;
        }
        const int32_t n = end - from;
        u -= l.ty * n, v += l.tx * n;
      }
    }
    for (int32_t x = 0; x < W_; x++) {
      const int32_t w = warm[x], b = bed[(ph[x] & WRAP) >> 7], l = 2450 + ((w * hot + ((w * w) >> 12) * 3 + hit[x] * 14) >> 4);
      const uint8_t* c = ink[b >> 10][l < 0 ? 0 : least(1023, ((b & 1023) * l) >> 12)];
      PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace ElasticRebound
