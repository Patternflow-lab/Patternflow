// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Exactly One
// Author:  patternflow-lab
// Lineage: original, pattern round 832, sheet 834. The toothpick sequence of
//          Applegate, Pol and Sloane, 2010, with sticks that burn out. From
//          memory
// Twin:    incoming/pattern-study/patterns/exactly-one.js (the JavaScript is the source of truth)
//
// The device's copy of Exactly One, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A spot on the grid keeps its age and nothing else, and a round asks
// only the ends that are growing. A stick is one line, drawn as a byte of
// heat to an LED. Where two meet the hotter one stays, and the colours are
// looked up once at the end. What runs on past the neighbour is left out
// where the next stick in line is hotter, for it would lie under it. The
// glass wants the hottest of 25 LEDs, so it takes five along each row first
// and then five rows. K1 two thirds of the way up from its middle with K2
// and K4 at the top is the most there is to draw. No floats in the drawing.
// 27.9 KB of statics, no PFMem.
//
// Buttons: K1 tap sends a ring of heat through the lace. In the frame it is pressed it starts at the lit stick nearest the middle, runs out to the edges, and every stick it passes flares up and cools again, those that had gone dark too. A tap that comes soon after another has less to give
// Knob 1: Stretch. How long the sticks are. Down here each is drawn in to a single point that burns the whiter for it, and the lace is a field of stars. On the way up they cool and the light runs out of them along the sticks. It opens in the middle, where each just reaches the next. From there they run on past their neighbours, and the longer they get the fewer are left of them. Every other line goes out, and then every other one of the rest. Up here a few long threads cross one another in wide open squares
// Knob 2: Glow. How long a stick goes on burning and how much it heats what lies beside it. Down here only the growing rim is lit and rings of it run through the dark. It opens in the middle, where the whitest sticks have a violet rim. From there up the rims fill the gaps between the sticks, and up here nothing goes out and the panel is one hot sheet with a few dark windows
// Knob 3: Glass. How much of the lace has set to glass. It opens down here, where all of it is sticks. On the way up a diamond of panes grows out of the middle of the panel. In there the sticks are the lead and stay black, and their light stands in the squares between them. The glass is as hot as the lace at first and cools as it sets, through violet and blue. Up here the whole panel is a window, as green as sea ice
// Knob 4: Swell. How far the lace is pushed up from behind. It opens down here, where it hangs flat. On the way up a ball rises in the middle and grows until it fills the panel. The squares on top of it get as wide as a thumb and those at its rim are squeezed to hairs

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ExactlyOne {
const char* NAME = "Exactly One";
const char* const KNOB_LABELS[4] = {"Stretch", "Glow", "Glass", "Swell"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// The sticks' middles stand on a grid, 192 to a step and 64 to an LED. X0, Y0 is the middle of the panel.
constexpr int32_t NX = 35, NY = 57, X0 = 17, Y0 = 28, SP = 192, SPOTS_ALL = NX * NY;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, HIGH_[4] = {1.0f, 4.0f, 1.0f, 1.0f};
// A spot that never had a stick, and how old one gets before its place is free again, at least and at most.
constexpr int32_t NONE = 255, OLD[2] = {14, 44};
// How fast the ends go, 65536 to a stick's half in a 1024th of a second: always so much, and so much shared by all the ends and six more.
constexpr int32_t RUSH[3] = {224, 4096, 6};
// How many rounds after the last stick was laid another is, when fewer ends than the third are at it, and when there are more.
constexpr int32_t CALM[3] = {6, 12, 12};
// A ring of heat gets so far in a millisecond, 1024 to an LED, warms a stick for so many of them, is over after so many and has all its strength again after so many, and how hot it makes one. FADE is how much it has lost when it gets to the rim.
constexpr int32_t WAVES = 3, SPREAD = 215, RISE = 180, LAST = 410, REST = 900, SHINE = 244, FADE = 110;
// How far from the middle the lace is pushed up, 64 to an LED: so far at once, and so much more by the end of the turn. And how much wider the middle gets by then, 64 to as wide again.
constexpr int32_t BALL[2] = {448, 3008}, SWOLLEN = 96;
// How far past its neighbour half a stick goes.
constexpr int32_t MORE = 340;
// Of 256, how much of what a stick lacks to white heat it gets when all of it is in one point.
constexpr int32_t GATHER = 216;
// How steeply the light falls off along a stick that is not all lit. This much takes two LEDs. And how bright it is next to the middle when the last LED before the neighbour has all of it.
constexpr int32_t SOFT = 500, NEXT = 450;
// Of 256, how bright the first LED that a knob brings up is to start with. Below the first of them it cannot be told from black, and the first clicks would show nothing. Past the neighbour it is half that, for there are many more of them and they would all come at once.
constexpr int32_t DARK[2] = {44, 24};
// As many as can grow at once.
constexpr int32_t ENDS = 768;
struct Stop { int32_t at; uint32_t c, half, cold; };  // how hot, and the light of a stick, of glass that has half cooled and of cold glass at that
constexpr Stop INK[7] = {{0, 0, 0, 0}, {36, 0x080024, 0x080028, 0x001428}, {87, 0x480054, 0x1c0060, 0x00405c}, {138, 0xc4004e, 0x3414b4, 0x008ca4}, {189, 0xff3668, 0x5a48ff, 0x00dcd0}, {230, 0xffc4c4, 0xccc4ff, 0xa8fff0}, {255, 0xfffcf6, 0xfaf8ff, 0xf8fffc}};

float stretchK = 0.0f, glowK = 2.0f, glassK = 0.0f, swellK = 0.06f;  // where the Lab opens them

static int32_t at_[4], on_, part_, f_, rate_, last_, seen_, glow_, life_, count_, wave_;
static uint32_t seed_;
static uint8_t age_[SPOTS_ALL], old_[SPOTS_ALL];  // how many rounds ago a stick was laid, and how old the one was that it took the place of
static uint16_t ends_[ENDS], next_[ENDS];
static int32_t wx_[WAVES], wy_[WAVES], wt_[WAVES], ws_[WAVES], rest_;
static uint32_t tone_[256], glass_[256];
static uint16_t along_[256];
static uint16_t ease_[65];  // how bright so many 64ths of an LED's worth of a stick are, 256 to a whole one
constexpr int32_t WIDE = W + 2;  // a line may run half over the rim, so there is one LED more on every side
static uint8_t key_[WIDE * (H + 2)];  // how warm an LED is
static uint8_t rows_[5][W], pane_[W * H];  // the warmest LED near each in a row, for five rows, and how warm a pane is
static int32_t fray_;  // how far the lines have gone that the longer ones push out, 16384 to all of it. It trails the knob by a tenth of a second, or every click would take a step off half the panel
static int32_t wait_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static inline int32_t longer(int32_t x, int32_t y) {  // how long the way x, y is, to one in seventy
  x = mag(x), y = mag(y);
  const int32_t a = most(x, y), b = least(x, y);
  return a ? a + ((b * b / a * 106) >> 8) : 0;
}
static int32_t root(int32_t n) {  // the whole part of the square root of n, up to 65536
  int32_t r = 0;
  for (int32_t b = 256; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
static uint32_t mix(uint32_t a, uint32_t b, int32_t f) {  // two colours, 256 to all of the second
  const uint32_t t = (uint32_t)f, k = 256u - t;
  return ((((a & 0xff00ffu) * k + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | (((((a >> 8) & 255u) * k + ((b >> 8) & 255u) * t) >> 8) << 8);
}

static void lay() {  // a new stick where it has been dark the longest
  int32_t best = -1, top = 0;
  for (int32_t q = 0; q < 16; q++) {
    const int32_t i = X0 - 10 + deal(21), j = Y0 - 19 + deal(39), o = j * NX + i;
    int32_t m = 80;
    for (int32_t y = -3; y <= 3; y++) for (int32_t x = -3; x <= 3; x++) m = least(m, age_[o + y * NX + x]);
    const int32_t v = m * 8 + deal(48);
    if (m * 5 >= life_ * 4 && v > top) top = v, best = o;
  }
  if (best < 0 || count_ == ENDS) return;
  old_[best] = age_[best], age_[best] = 0, ends_[count_++] = (uint16_t)best, last_ = 0;
}
static void round_() {  // every end that touches nothing gets a stick across it
  for (int32_t o = 0; o < SPOTS_ALL; o++) if (age_[o] < NONE - 1) age_[o]++;
  int32_t n = 0, seen = 0;
  for (int32_t e = 0; e < count_ && n < ENDS - 1; e++) {
    const int32_t o = ends_[e], j = o / NX, i = o - j * NX, way = (i + j) & 1 ? NX : 1;
    for (int32_t s = -1; s <= 1; s += 2) {  // what lies across this end can only be reached from the other side of it too
      const int32_t q = o + s * way, x = way == 1 ? i + s : i, y = way == 1 ? j : j + s;
      if (x < 1 || y < 1 || x > NX - 2 || y > NY - 2 || age_[q] < life_ || (age_[q - way] < life_ && age_[q + way] < life_)) continue;
      next_[n++] = (uint16_t)q;
      if (mag(x - X0) < 12 && mag(y - Y0) < 23) seen++;
    }
  }
  for (int32_t e = 0; e < n; e++) { const int32_t q = next_[e]; ends_[e] = (uint16_t)q, old_[q] = age_[q], age_[q] = 0; }
  count_ = n, last_++, seen_ = seen;
  if (last_ >= (seen < CALM[2] ? CALM[0] : CALM[1])) lay();
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = f_ = last_ = wave_ = 0, rest_ = REST, seen_ = 1, rate_ = 700 * 256, glow_ = 7680, life_ = 30;
  for (int32_t i = 0; i < 4; i++) at_[i] = 0;
  for (int32_t i = 0; i < WAVES; i++) wx_[i] = wy_[i] = ws_[i] = 0, wt_[i] = -1;
  for (int32_t i = 0, j = 1; i < 256; i++) {
    while (i > INK[j].at) j++;
    const int32_t part = (i - INK[j - 1].at) * 256 / (INK[j].at - INK[j - 1].at);
    tone_[i] = mix(INK[j - 1].c, INK[j].c, part), along_[i] = (uint16_t)part;
  }
  memset(age_, NONE, sizeof age_), memset(old_, NONE, sizeof old_);
  memset(pane_, 255, sizeof(pane_));
  wait_ = 0;
  const int32_t down = deal(25), o = (Y0 - 12 + down) * NX + X0 - 5 + deal(11);
  age_[o] = 0, ends_[0] = (uint16_t)o, count_ = 1;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&stretchK, &glowK, &glassK, &swellK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], HIGH_[i], (HIGH_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor(*knob[i] * 65536.0f + 0.5f), d = to - at_[i];
    at_[i] = !on_ || mag(d) < 128 ? to : at_[i] + d * ms / (ms + 40);
  }
  const int32_t out = most(at_[0], 0) >> 2, lag = out - fray_;
  fray_ = !on_ || mag(lag) < 32 ? out : fray_ + lag * ms / (ms + 120);
  on_ = 1;
  wait_ = least(wait_ + ms, 1000);
  const int32_t k2 = at_[1], of = (k2 >> 3) & 16383;  // seven and a half rounds at the bottom, thirty in the middle and 120 up here. It goes straight to the middle and by the same part of itself from there
  glow_ = k2 < 131072 ? 1920 + ((k2 * 45) >> 10) : ((1920 * (16384 + ((of * (36864 + ((of * 12288) >> 14))) >> 14))) >> 14) << (2 * (k2 >> 17));
  life_ = clip(glow_ >> 8, OLD[0], OLD[1]);
  for (int32_t i = 0; i < WAVES; i++) if (wt_[i] >= 0) wt_[i] = wt_[i] + ms > 1000 ? -1 : wt_[i] + ms;
  rest_ = least(rest_ + ms, REST);
  if (input.btnPressed[0]) {
    int32_t best = 1 << 30;
    const int32_t i = wave_;
    for (int32_t y = -18; y <= 18; y++) for (int32_t x = -9; x <= 9; x++) {
      const int32_t a = age_[(Y0 + y) * NX + X0 + x], v = longer(x * 64, y * 64) + (a < 8 ? 1024 : a < 160 ? 0 : 4096);
      if (v < best) best = v, wx_[i] = x * SP, wy_[i] = y * SP;
    }
    wt_[i] = ms, ws_[i] = 256 * rest_ / REST, rest_ = 0, wave_ = (i + 1) % WAVES;
  }
  const int32_t want = (RUSH[0] + RUSH[1] / (seen_ + RUSH[2])) * 256;
  rate_ += ((want - rate_) * least(ms, 64)) >> 8;
  f_ += (rate_ >> 4) * ms * 64 / 1000;
  while (f_ >= 65536) f_ -= 65536, round_();
}

static bool beyond_;  // whether the light has run past the sticks' neighbours
static int32_t near_, past_, dark_;  // how bright a stick is next to its middle or past its neighbour, there without the limits, and at its end, 256 and over to all of it
static int32_t soon_, late_;  // how much is left of the light of every other line, 256 to all of it, and of that of every other one of the rest
static int16_t own_[256];  // how hot a stick is, drawn in as far as it is now
static int32_t cool_, swell_, flat_, reached_, px_, py_, press_;
static int32_t wider_[129];  // how much wider the middle is than it was at every 128th of the way out to the rim
static bool running_;

// Where two sticks meet the brighter is seen.
static inline void put(uint8_t* at, int32_t c, int32_t part) {
  const int32_t k = (c * ease_[part]) >> 8, was = *at;
  *at = (uint8_t)(k > was ? k : was);
}
static int32_t ring(int32_t x, int32_t y) {  // how hot the rings have made what lies here
  int32_t hot = 0;
  for (int32_t i = 0; i < WAVES; i++) {
    if (wt_[i] < 0) continue;
    const int32_t d = longer(x - wx_[i], y - wy_[i]), t = wt_[i] - d * 16 / SPREAD;
    if (t <= 0 || t >= LAST) continue;
    const int32_t g = t < RISE ? (RISE - t) * 256 / RISE : (LAST - t) * 256 / (LAST - RISE);
    hot = most(hot, (ws_[i] * (((t < RISE ? 256 - ((g * g) >> 8) : g) * most(256 - ((d * FADE) >> 12), 0)) >> 8)) >> 8);
  }
  return hot;
}
static inline void bend() {  // where that is seen with the lace pushed up in the middle, and how close together the lines lie there, 16384 for not at all
  press_ = 16384;
  if (!swell_) return;
  const int32_t q = (longer(px_, py_) * reached_) >> 16;
  if (q >= 1280) return;
  if (q >= 1024) { press_ = flat_ + (((16384 - flat_) * (q - 1024)) >> 8); return; }
  const int32_t i = q >> 3, scale = wider_[i] + (((wider_[i + 1] - wider_[i]) * (q & 7)) >> 3);
  px_ = (px_ * scale) >> 14, py_ = (py_ * scale) >> 14, press_ = ((((scale >> 2) * (scale >> 2)) >> 14) * (flat_ >> 2)) >> 8;
}
static inline void stroke(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t len, int32_t dim, int32_t c0, int32_t left, int32_t heat, int32_t lean, bool low, bool high) {  // a line of light from a to b, shared out between the two LEDs it runs between
  const int32_t ex = bx - ax, ey = by - ay;
  const bool tall = mag(ey) > mag(ex);
  const int32_t e = (tall ? ey : ex) >> 1, g = (tall ? ex : ey) >> 1, c = ((tall ? ay + by : ax + bx) >> 1) - 32, far = mag(e);
  const bool fades = dark_ < 256;
  const int32_t knee = !beyond_ ? 32 : len == SP + MORE ? far * SP / (SP + MORE) : far * SP / most(len, SP), less = fades ? (near_ - past_) * 256 / most(far - knee, 64) : 1, rim = beyond_ ? 64 : 32;  // what the light has not reached goes dark within an LED past the neighbour, and within half of one next to the middle
  const int32_t lit = dark_ ? far : least(far, knee + most(near_ * 256 / less, rim));  // how far out there is anything to draw
  const int32_t m0 = most((c - (low ? knee : lit)) >> 6, 0), m1 = least((c + (high ? knee : lit) + 63) >> 6, (tall ? H : W) - 1), edge = (tall ? W : H) - 1;
  const int32_t c1 = (tall ? ax + bx : ay + by) >> 1, side = mag(g) + 64;
  if (m0 > m1 || c1 + side < 0 || c1 - side > (edge + 1) * 64) return;
  const int32_t slope = e ? g * 16384 / e : 0, warm = cool_ / most(beyond_ ? knee : far, 64), wane = beyond_ ? 6 : 5, step = tall ? WIDE : 1, over = tall ? 1 : WIDE;
  int32_t d = m0 * 64 - c, v = (c1 - 32) * 256 + ((d * slope) >> 6);
  uint8_t* row = key_ + WIDE + 1 + m0 * step;
  const int32_t tilt = lean ? (e < 0 ? -lean : lean) * 128 / most(far, 64) : 0;
  if (!fades && !heat) {  // the same once more for a stick that is lit from end to end, with nothing of this to ask at every LED
    const int32_t c = c0 * 256;
    for (int32_t m = m0; m <= m1; m++, d += 64, v += slope, row += step) {
      const int32_t n = v >> 14;
      if ((uint32_t)(n + 1) > (uint32_t)(edge + 1)) continue;
      const int32_t b = (v >> 8) & 63, q = mag(d);
      int32_t h = (((own_[clip((c + q * warm) >> 8, 0, 255)] * left) >> 8) * dim) >> 8;
      if (q > far) h = (h * (64 + far - q)) >> 6;
      uint8_t* at = row + n * over;
      put(at, h, 64 - b);
      if (b) put(at + over, h, b);
    }
    return;
  }
  for (int32_t m = m0; m <= m1; m++, d += 64, v += slope, row += step) {
    const int32_t n = v >> 14;
    if ((uint32_t)(n + 1) > (uint32_t)(edge + 1)) continue;
    const int32_t b = (v >> 8) & 63, q = mag(d), out = q - knee;
    int32_t own = (own_[clip(c0 + ((q * warm) >> 8), 0, 255)] * left) >> 8;
    if (heat) own += (most(SHINE - own, 0) * clip(heat + ((d * tilt) >> 8), 0, 256)) >> 8;
    int32_t h = (own * dim) >> 8;
    if (q > far) h = (h * (64 + far - q)) >> 6;
    if (fades && out > 0) {
      const int32_t dull = clip(near_ - ((out * less) >> 8), dark_, 256), seen = dull + ((dull * (256 - dull)) >> 9);  // quick to leave the black and slow to get white
      h = (h * (256 - (((256 - seen) * least(out, rim)) >> wane))) >> 8;
    }
    uint8_t* at = row + n * over;
    put(at, h, 64 - b);
    if (b) put(at + over, h, b);
  }
}
static inline bool under(int32_t q, int32_t was) { return beyond_ && was && age_[q] && age_[q] <= was; }  // what runs on past the neighbour lies under the next stick in line, if that one is hotter, and need not be drawn
static void stick(int32_t i, int32_t j, int32_t a, int32_t part) {
  const int32_t c0 = 255 - ((a * cool_) >> 16), was = a >> 8;
  const int32_t x = (i - X0) * SP + 32, y = (j - Y0) * SP + 32;
  const int32_t warm = running_ && was < 160 ? least(160 - was, 128) : 0;
  if (c0 + (cool_ >> 8) <= 0 && !warm) return;
  const int32_t across = (i + j) & 1, len = a < 256 || !beyond_ ? (SP * part) >> 8 : SP + ((MORE * least(a - 256, 256)) >> 8);
  const int32_t lit = a > 255 || beyond_ ? 256 : part + (((256 - part) * least(near_, 256)) >> 8);  // where the sticks are points a new one comes up slowly
  const int32_t ux = across ? 0 : len, uy = across ? len : 0, o = j * NX + i, hop = across ? 2 * NX : 2, line = across ? i - X0 : j - Y0, left = line & 1 ? (line & 2 ? late_ : 256) : soon_;
  const int32_t heat = warm ? (ring(x - ux, y - uy) * warm) >> 7 : 0, hotter = warm ? (ring(x + ux, y + uy) * warm) >> 7 : 0;  // at its two ends
  if ((c0 + (cool_ >> 8) <= 0 || !left) && !heat && !hotter) return;
  px_ = x - ux, py_ = y - uy;
  bend();
  const int32_t ax = px_, ay = py_, p0 = press_;
  px_ = x + ux, py_ = y + uy;
  bend();
  stroke(2048 + ax, 4096 + ay, 2048 + px_, 4096 + py_, len, (least(112 + (((p0 + press_) * 80) >> 14), 256) * lit) >> 8, c0, left, (heat + hotter) >> 1, hotter - heat, under(o - hop, was), under(o + hop, was));
}

static void widen(int32_t y) {  // the warmest of the five LEDs about each in a row
  uint8_t* const to = rows_[(y + 5) % 5];
  if (y < 0 || y >= H) { memset(to, 0, W); return; }
  uint8_t row[W + 4] = {0};
  memcpy(row + 2, key_ + (y + 1) * WIDE + 1, W);
  int32_t a = most(row[0], row[1]), b = most(row[1], row[2]);
  for (int32_t x = 0; x < W; x++) {
    const int32_t c = most(row[x + 2], row[x + 3]);
    to[x] = (uint8_t)most(most(a, c), row[x + 4]);
    a = b, b = c;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = at_[0], k4 = least((most(at_[3] - 3932, 0) * 1089) >> 12, 16384);
  const int32_t k3 = at_[2] >> 1;
  const int32_t wide = (65536 + k1) >> 2;  // how far the light has run out along the sticks, 16384 to where they meet and as much again to the end of the turn
  const int32_t shut = most(16384 - wide, 0) >> 6;
  const int32_t gather = (shut * (shut + 256) * GATHER) >> 17;  // how much of what it lacks to white heat one gets as it is drawn in
  for (int32_t i = 0; i < 256; i++) own_[i] = (int16_t)(i + ((((255 - i) * gather >> 8) * least(i * 4, 255)) >> 8));
  beyond_ = wide > 16384;
  const int32_t fall = ((beyond_ ? MORE : SP - 32) * SOFT) >> 8, open = beyond_ ? wide - 16384 : wide;
  const int32_t from = beyond_ ? DARK[1] + (SOFT >> 2) : DARK[0] + (SOFT >> 3);
  near_ = open ? from + ((open * ((beyond_ ? 256 + fall : NEXT) - from)) >> 14) : 0, past_ = near_ - fall + (beyond_ ? 0 : (open * (256 + fall - NEXT)) >> 14), dark_ = clip(past_, 0, 256);
  const int32_t f = f_ >> 8;
  cool_ = 16711680 / glow_;  // how much a stick cools in a round. Its end is a round younger than its middle, and that much warmer
  const int32_t lost = 255 - ((least(at_[1], 131072) * 75) >> 17) - ((most(at_[1] - 131072, 0) * 61) >> 16);  // how much colder than a stick the LEDs beside it are
  soon_ = 256 - least((fray_ * 5) >> 8, 256), late_ = 256 - clip(((fray_ - 3277) * 5) >> 8, 0, 256);  // the first lot is gone three quarters of the way out and the second at the end, and every fourth line stays
  const int32_t even = least(k4 >> 2, 256);
  for (int32_t i = 0; i <= 64; i++) {  // how bright an LED is that has i 64ths of a stick. As the lace is pushed up and its lines run between the LEDs, seven eighths for a half, or they would blink on their way from one to the next. The first clicks go easier on the one that has next to nothing of it
    const int32_t none = 64 - i, less = 256 - ((none * none) >> 4), more = 256 - (none * none * none >> 10);
    ease_[i] = (uint16_t)(less + (((more - less) * even) >> 8));
  }
  const int32_t swollen = root(k4 * 4) * SWOLLEN, ball = BALL[0] + ((k4 * BALL[1]) >> 14);  // how much wider the middle is than it was, and how far out that goes
  flat_ = 268435456 / (16384 + swollen), reached_ = 67108864 / ball;  // how close together the lines lie at its rim, and 1024 to the way out to that
  for (int32_t i = 0; k4 && i <= 128; i++) wider_[i] = ((16384 + swollen) << 14) / (16384 + ((swollen * i) >> 7));
  swell_ = k4, running_ = false;
  for (int32_t i = 0; i < WAVES; i++) running_ |= wt_[i] >= 0;
  memset(key_, 0, sizeof key_);
  for (int32_t j = Y0 - 23; j <= Y0 + 23; j++) {
    for (int32_t i = X0 - 13, o = j * NX + i; i <= X0 + 13; i++, o++) {
      const int32_t a = age_[o];
      if (a == NONE) continue;
      if (!a && old_[o] < NONE) stick(i, j, old_[o] * 256 + f, 256);
      stick(i, j, a * 256 + f, a ? 256 : f);
    }
  }
  memset(key_, 0, WIDE), memset(key_ + (H + 1) * WIDE, 0, WIDE);  // what was drawn just outside the panel lights nothing in it
  for (int32_t y = 1; y <= H; y++) key_[y * WIDE] = key_[y * WIDE + W + 1] = 0;
  const int32_t gone = k3 - ((((((k3 * k3) >> 15) * (32768 - k3)) >> 15) * 5) >> 3);  // how far the turn has come. Panes come out of the corners last and there is little of them there, so it holds back on the way and has some left for the end
  const int32_t edge = k3 ? ((gone * 136) >> 9) + 128 : 0, rise = least(wait_, 255), thin = 256 - (shut >> 2);  // how far from the middle the lace is glass, 64 to an LED and half as far across as up and down. It goes over from one to the other within ten. And a pane takes a quarter of a second to warm up, or a whole square would light at once where a new stick is laid, and gets up to a quarter less where the sticks are drawn in to points, for the light of one is spread over all of it
  wait_ = 0;
  if (edge) for (int32_t y = -2; y < 2; y++) widen(y);
  else memset(pane_, 255, sizeof(pane_));
  const int32_t half = clip((((k3 >> 7) - 64) * 683) >> 8, 0, 256), cold = clip((((k3 >> 7) - 160) * 683) >> 8, 0, 256);  // The glass stays as hot as the lace for a quarter of the turn, is violet at five eighths of it and green at the end
  uint32_t here = 0, into = 0;
  for (int32_t i = 1, j = 0; edge && i < 256; i++) {
    while (i > INK[j].at) j++, here = into, into = mix(mix(INK[j].c, INK[j].half, half), INK[j].cold, cold);
    glass_[i] = mix(here, into, along_[i]);
  }
  uint8_t* pane = pane_;
  for (int32_t o = WIDE + 1, y = 0; y < H; y++, o += 2) {
    if (edge) widen(y + 2);
    const uint8_t *r0 = rows_[0], *r1 = rows_[1], *r2 = rows_[2], *r3 = rows_[3], *r4 = rows_[4];
    int32_t in = edge - (63 * 2 + mag(2 * y - 127)) * 32;  // how far inside the glass an LED is. 643 is all the way
    for (int32_t x = 0; x < W; x++, o++, pane++, in += x <= 31 ? 128 : x > 32 ? -128 : 0) {
      const uint8_t* at = key_ + o;
      uint32_t c;
      if (in >= 3) {
        const int32_t by = (most(most(most(r0[x], r1[x]), most(r2[x], r3[x])), r4[x]) * thin) >> 8, has = least(by, *pane + rise), lead = *at;
        *pane = (uint8_t)has;
        int32_t lit = most(has - lead, 0);
        if (in >= 643) c = lit ? glass_[lit] : 0;
        else {
          const int32_t turn = (((in * 102) >> 8) * 3) >> 1;
          int32_t h = lead;
          if (lost < 255) h = most(h, most(most(at[-1], at[1]), most(at[-WIDE], at[WIDE])) - lost);
          h = (h * clip(384 - turn, 0, 256)) >> 8, lit = (lit * least(turn, 256)) >> 8;
          c = lit > h ? glass_[lit] : tone_[h];
        }
      } else {
        int32_t h = *at;
        if (lost < 255) h = most(h, most(most(at[-1], at[1]), most(at[-WIDE], at[WIDE])) - lost);
        if (edge) *pane = 255;
        c = tone_[h];
      }
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace ExactlyOne
