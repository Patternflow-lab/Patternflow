// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Glancing Angle
// Author:  patternflow-lab
// Lineage: original, pattern round 758, sheet 760; glancing angle deposition, the way thin films of slanted and zigzag columns are grown, for the blades (from memory)
// Twin:    incoming/pattern-study/patterns/glancing-angle.js (the JavaScript is the source of truth)
//
// The device's copy of Glancing Angle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame goes over the 32768 places for a grain once, to let the light
// in from the bottom, and throws forty grains in a thirtieth of a second, or
// two hundred at the most while the surface is behind. The first frame grows
// the whole panel, which is thirty thousand of them.
//
// Only the knobs are floats, and libm is never called. The grains take a bit
// each, 4 KB, and the LEDs a hue and a heat, 16 KB. The colours are 1.5 KB and
// nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GlancingAngle {
const char* NAME = "Glancing Angle";
const char* const KNOB_LABELS[4] = {"Lamps", "Graze", "Soak", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, U_ = 128, R_ = 256, N_ = 8192;  // the grains are half an LED across, so an LED holds four of them
constexpr int32_t OPEN = 14, DEEP = 112, FLY = 16, FAST = 150, SWEEP = 11, EDGE = 230, DIM = 120;
constexpr int32_t STOP[5] = {0, 70, 150, 212, 255};
constexpr uint8_t LIGHT[5][2][15] = {  // for each tint, what those five are by the first lamp and by the second
  {{0, 0, 0, 36, 6, 74, 132, 88, 178, 240, 222, 208, 255, 250, 238}, {0, 0, 0, 36, 6, 74, 132, 88, 178, 240, 222, 208, 255, 250, 238}},
  {{0, 0, 0, 70, 0, 60, 200, 16, 132, 250, 112, 176, 255, 232, 240}, {0, 0, 0, 4, 30, 54, 20, 112, 168, 130, 208, 236, 240, 252, 255}},
  {{0, 0, 0, 70, 44, 0, 206, 150, 10, 255, 206, 84, 255, 248, 214}, {0, 0, 0, 40, 0, 92, 118, 24, 220, 196, 120, 255, 252, 236, 255}},
  {{0, 0, 0, 0, 44, 46, 0, 150, 116, 110, 240, 190, 236, 255, 240}, {0, 0, 0, 8, 12, 104, 34, 66, 238, 112, 172, 255, 232, 244, 255}},
  {{0, 0, 0, 36, 6, 74, 132, 88, 178, 240, 222, 208, 255, 250, 238}, {0, 0, 0, 8, 12, 104, 34, 66, 238, 112, 172, 255, 232, 244, 255}},
};
constexpr int32_t GRAZE[5] = {300, 1000, 2400, 3300, 4600};  // how far across a grain comes for every one it comes up, 256 for the same
constexpr int32_t LEAN[3] = {-290, 400, -40};  // three turns of a lamp come in at three slopes, so that close work has long blades after it
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float lampsK = 0.0f, grazeK = 2.0f, soakK = 0.0f, tintK = 0.06f;  // where the Lab opens them

struct Grain { int32_t x, y, dy, a, t; };
static uint32_t bits[R_ * 4], dice = 0;
static uint8_t hue_[N_], heat[N_];  // hue is 0 where the first lamp laid the grains and 255 where the second did. heat is 255 as one lands
static uint8_t ink[2][256][3], row_[2][U_ + 2];
static uint32_t go[256];
static uint8_t air[256];
static int32_t sum_[W_], on_[H_], k_[4], lit_ = -1, us = 0, top_ = 0, goal = 0, side = 0, turn_ = 0, lean = 0, soon = 0, since = 0, rush = 0, owe = 0, cool = 0, next_ = 0;
static Grain fly[FLY];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t draw16() { dice = dice * 1664525u + 1013904223u; return (int32_t)(dice >> 16); }
static inline int32_t has(int32_t x, int32_t y) { return (int32_t)((bits[((y & 255) << 2) | ((x >> 5) & 3)] >> (x & 31)) & 1u); }  // whether there is a grain
static inline int32_t led(int32_t x, int32_t y) { return (((y >> 1) & 127) << 6) | ((x >> 1) & 63); }

void setup() {
  for (int32_t i = 0; i < R_ * 4; i++) bits[i] = i < 4 ? 0xFFFFFFFFu : 0u;
  for (int32_t i = 0; i < N_; i++) hue_[i] = 0, heat[i] = 0;
  for (int32_t i = 0; i < H_; i++) on_[i] = 0;
  for (int32_t i = 0; i < FLY; i++) fly[i] = Grain{0, 0, 0, 0, 0};
  dice = esp_random();
  side = draw16() & 1, turn_ = draw16() % 3;
  top_ = R_, goal = R_ * 256, lit_ = -1, us = lean = soon = since = rush = owe = cool = next_ = 0, first = true;
}

static inline int32_t longer(int32_t lamp, int32_t r) { return ((4200 + r * 4) * (256 + (lamp ? k_[0] : -k_[0]))) >> 8; }
static void leg(bool by) {  // the other lamp takes over, for as long as K1 gives it. By hand it always does, and by itself not where K1 gives it next to nothing
  const int32_t r = draw16() & 1023;
  if (by || longer(side ^ 1, r) > 600) side ^= 1, since = 0;
  turn_ = (turn_ + 1) % 3, lean = LEAN[turn_] + (r >> 3) - 64, soon = most(1800, longer(side, r));
}
static void land(int32_t x, int32_t y, int32_t a) {
  int32_t sum = a * 510, n = 2;
  for (int32_t v = -1; v < 2; v++) for (int32_t u = -1; u < 2; u++) if (has(x + u, y + v)) sum += hue_[led(x + u, y + v)], n++;
  bits[((y & 255) << 2) | ((x >> 5) & 3)] |= 1u << (x & 31);
  hue_[led(x, y)] = (uint8_t)(sum / n), heat[led(x, y)] = 255;
  while (y > top_) {  // the place after next is cleared for it
    top_++;
    const int32_t c = ((top_ + 6) & 255) << 2;
    for (int32_t i = 0; i < 4; i++) bits[c + i] = 0;
    if (top_ & 1) for (int32_t i = 0, z = led(0, top_ + 6); i < W_; i++) heat[z + i] = 0, hue_[z + i] = (uint8_t)(a * 255);
  }
}
static void drop() {  // one grain, from below the lowest point in a straight line to the first thing in its way
  const int32_t a = side, k = clip(k_[1] + lean, 0, 1024), g = least(3, k >> 8);
  const int32_t slope = ((GRAZE[g] + (((GRAZE[g + 1] - GRAZE[g]) * (k - g * 256)) >> 8)) * (240 + (draw16() & 31))) >> 8;
  const int32_t dx = slope > 256 ? 256 : slope, dy = slope > 256 ? 65536 / slope : 256, end = top_ - DEEP;
  int32_t x = draw16() & 32767, y = (top_ + 2) * 256, cx = x >> 8, cy = top_ + 2;
  for (;;) {
    x = (a ? x + dx : x - dx) & 32767, y -= dy;
    if ((y >> 8) < end || has(x >> 8, y >> 8)) break;
    cx = x >> 8, cy = y >> 8;
  }
  for (int32_t h = 0; h < 4; h++) {  // it settles into the corner with the most round it
    int32_t best = -1, bx = cx, by = cy, near[5][5];
    for (int32_t j = 0; j < 5; j++) for (int32_t i = 0; i < 5; i++) near[j][i] = has(cx + i - 2, cy + j - 2);
    for (int32_t j = 1; j < 4; j++) for (int32_t i = 1; i < 4; i++) {
      if (near[j][i]) continue;
      int32_t c = i == 2 && j == 2 ? 1 : 0;
      for (int32_t v = -1; v < 2; v++) c += 2 * (near[j + v][i - 1] + near[j + v][i] + near[j + v][i + 1]);
      if (c > best) best = c, bx = cx + i - 2, by = cy + j - 2;
    }
    if (bx == cx && by == cy) break;
    cx = bx, cy = by;
  }
  Grain& f = fly[next_];
  if (first || f.t || (dice >> 29)) { land(cx, cy, a); return; }
  f = Grain{cx & 127, cy * 256 + 128, dy, a, 0}, f.t = 300 + (draw16() & 127), next_ = (next_ + 1) % FLY;  // a few are seen coming
}
static void step(int32_t d) {  // d thousandths of a second
  if ((soon -= d) < 0) leg(false);
  goal += d * (rush > 0 ? 3400 : 2600) / 1000, rush = most(0, rush - d);  // the lowest point is let down five LEDs a second, and as many grains are thrown as that takes
  owe += d * clip(1200 + (goal - top_ * 256) * 2, 0, 6400);
  for (int32_t n = 0; owe > 1000 && n < 200; n++) owe -= 1000, drop();
  owe = least(1000, owe), cool += d * 260;
  const int32_t c = cool / 1000;
  cool -= c * 1000;
  for (int32_t y = 0; y < DEEP + 8; y += 2) { uint8_t* h = heat + led(0, top_ + 4 - y); for (int32_t i = 0; i < W_; i++) if (h[i]) h[i] = (uint8_t)most(0, h[i] - c); }
  for (int32_t i = 0; i < FLY; i++) if (fly[i].t && (fly[i].t -= d) <= 0) fly[i].t = 0, land(fly[i].x, fly[i].y >> 8, fly[i].a);
  since = least(4000, since + d);  // the light of the lamp that is on goes up the panel, and the other one's falls back behind it
  const int32_t to = side << 14;
  for (int32_t i = 0; i < H_ && i * SWEEP <= since; i++) on_[i] += (to - on_[i]) * d / 420;
  if (top_ > 1048576) { top_ -= 524288, goal -= 134217728; for (int32_t i = 0; i < FLY; i++) fly[i].y -= 134217728; }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&lampsK, &grazeK, &soakK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
    if (first || i > 1 || (d < 7 && d > -7)) continue;
    rush = 900;  // it grows faster while K1 or K2 is turned, and the lamp that K1 is turned to comes on, so that the turn is soon seen
    if (i == 0 && side != (d > 0 ? 1 : 0)) leg(true);
  }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = us / 1000;
  us -= d * 1000;
  if (first) { for (int32_t i = 0; i < 250; i++) step(100); first = false, soon = 500, rush = 1500; }
  if (input.btnPressed[0]) leg(true), rush = 1200;
  step(d);
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  for (int32_t p = 0; p < 2; p++) {
    int32_t one[15];
    for (int32_t i = 0; i < 15; i++) one[i] = (LIGHT[l][p][i] * (256 - f) + LIGHT[l + 1][p][i] * f) >> 8;
    for (int32_t i = 0, j = 0; i < 256; i++) {
      while (j < 3 && i > STOP[j + 1]) j++;
      const int32_t h = (i - STOP[j]) * 256 / (STOP[j + 1] - STOP[j]);
      for (int32_t z = 0; z < 3; z++) ink[p][i][z] = (uint8_t)((one[j * 3 + z] * (256 - h) + one[j * 3 + 3 + z] * h) >> 8);
    }
  }
}

static uint32_t mend(int32_t w, int32_t yy) {  // before the light goes in, a gap of a grain, or of two along, is closed, and a grain that hangs on by itself is left out
  const uint32_t* r = bits + ((yy & 255) << 2);
  const uint32_t b = r[w], up = bits[(((yy + 1) & 255) << 2) | w], down = bits[(((yy - 1) & 255) << 2) | w];
  const uint32_t left = (b << 1) | (r[(w + 3) & 3] >> 31), right = (b >> 1) | (r[(w + 1) & 3] << 31);
  const uint32_t more = (b << 2) | (r[(w + 3) & 3] >> 30), last = (b >> 2) | (r[(w + 1) & 3] << 30);
  return (b & (((left | right) & (up | down)) | (left & right))) | (left & (right | last)) | (more & right) | (up & down);
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  if (k_[3] != lit_) lit_ = k_[3], light();
  const int32_t k = k_[2], skin = 243 + ((k * (k < 0 ? 75 : 11)) >> 8), body = 20 + ((k * (k < 0 ? 20 : 14)) >> 8), base = (goal >> 9) + OPEN;
  for (int32_t l = 0; l < 256; l++) air[l] = (uint8_t)(l + ((EDGE + 3 - l) >> 2)), go[l] = (uint32_t)(((least(255, body + ((l * l) >> 9) + ((l * 148) >> 8)) + 1024) << 8) | ((l * skin) >> 8));  // what a grain shows of the light that reaches it and what it lets by. In the open it comes back a quarter at a time, so that a small hole stays dim
  for (int32_t x = 0; x < U_ + 2; x++) row_[0][x] = EDGE;
  for (int32_t d = 0, a = 0; d < H_; d++) {  // from the bottom up, the way the light goes in
    const int32_t far = (256 - ((d * 92) >> 7)) * 21, on = on_[d] >> 6, y = H_ - 1 - d, up = base - d;
    const int32_t one = DIM + (((256 - DIM) * 255 * (256 - on)) >> 16), two = DIM + (((256 - DIM) * 255 * on) >> 16);
    for (int32_t x = 0; x < W_; x++) sum_[x] = 0;
    for (int32_t yy = up * 2 + 1; yy >= up * 2; yy--, a ^= 1) {
      uint8_t* from = row_[a];  // one along, so that there is a grain to look at before the first and after the last
      uint8_t* to = row_[a ^ 1] + 1;
      from[0] = from[U_], from[U_ + 1] = from[1];
      const bool gone = yy > top_ + 5;
      for (int32_t w = 0; w < 4; w++, from += 32, to += 32) {
        uint32_t b = gone ? 0u : mend(w, yy);
        if (!b) { for (int32_t x = 0; x < 32; x++) to[x] = air[from[x + 1]]; continue; }
        int32_t* s = sum_ + w * 16;
        for (int32_t x = 0; x < 32; x += 2, b >>= 2) {  // the two that share an LED
          const uint32_t p = from[x + 1], q = from[x + 2], i = 0u - (b & 1u), j = 0u - ((b >> 1) & 1u);
          const uint32_t g = go[(p * 2 + q + from[x]) >> 2] & i, f = go[(q * 2 + from[x + 3] + p) >> 2] & j;
          to[x] = (uint8_t)(g | (air[p] & ~i)), to[x + 1] = (uint8_t)(f | (air[q] & ~j)), s[x >> 1] += (int32_t)((g >> 8) + (f >> 8));
        }
      }
    }
    const uint8_t *h = hue_ + ((up & 127) << 6), *t = heat + ((up & 127) << 6);
    for (int32_t x = 0; x < W_; x++) {
      const int32_t c = sum_[x];
      if (!c) continue;  // the canvas is black already
      const int32_t m = h[x], n = 255 - m, lamp = m == 0 ? one : n == 0 ? two : DIM + (((256 - DIM) * (m * on + n * (256 - on))) >> 16);
      const int32_t v = least(255, most((t[x] * (c >> 10)) >> 2, ((((c & 1023) * far) >> 14) * lamp) >> 8));
      const uint8_t *i = ink[0][v], *o = ink[1][v];
      if (m == 0 || n == 0) {  // most LEDs hold the grains of one lamp, and 255 of a colour in 256 is one less
        const uint8_t* q = m ? o : i;
        PFCanvas::setPixel(x, y, (uint8_t)(q[0] - (q[0] > 0)), (uint8_t)(q[1] - (q[1] > 0)), (uint8_t)(q[2] - (q[2] > 0)));
        continue;
      }
      PFCanvas::setPixel(x, y, (uint8_t)((i[0] * n + o[0] * m) >> 8), (uint8_t)((i[1] * n + o[1] * m) >> 8), (uint8_t)((i[2] * n + o[2] * m) >> 8));
    }
  }
  for (int32_t f = 0; f < FLY; f++) if (fly[f].t) for (int32_t q = 0; q < 14; q++) {  // the grains on their way in
    const Grain& g = fly[f];
    const int32_t n = (g.t + q * 7) * FAST / 1000, y = H_ - 1 - base + ((g.y + n * 2 * g.dy) >> 9);
    if (y < 0 || y >= H_) continue;
    const uint8_t* i = ink[g.a][170 - q * 12];
    PFCanvas::setPixel(((g.x >> 1) + (g.a ? -n : n)) & 63, y, i[0], i[1], i[2]);
  }
  PFCanvas::present();
}
}  // namespace GlancingAngle
