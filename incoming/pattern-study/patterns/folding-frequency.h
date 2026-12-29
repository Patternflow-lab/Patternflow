// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Folding Frequency
// Author:  patternflow-lab
// Lineage: original, pattern round 771, sheet 773. Two samples to a wave is Harry Nyquist's limit of 1928, and the frequency where what is finer folds back is called the folding frequency
// Twin:    incoming/pattern-study/patterns/folding-frequency.js (the JavaScript is the source of truth)
//
// The device's copy of Folding Frequency, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A setting of the knobs takes about eighty multiplications in 64 bits, once
// a frame, and after that all of it fits in 32. Every other LED takes about
// twenty of those: how far round it is wrung, the wave there and the swell on
// top of it. The one between takes one, for the wave is smooth until it is cut
// into crests. How fine it is costs nothing more, since that is how far this LED
// is from the one to its left and the one above.
// While a knob turns there are two pictures on top of each other, the one it leaves
// and the one it goes to. The one it leaves is worked out once and held, so only
// one frame in fourteen costs twice.
//
// Only the knobs are floats, and libm is never called. Tables are 7 KB, and the
// picture that is held is 16 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FoldingFrequency {
const char* NAME = "Folding Frequency";
const char* const KNOB_LABELS[4] = {"Fine", "Ways", "Swell", "Whirl"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t STEP = 16667, FADE_ = 14;  // sixty steps a second, and a turned knob comes in over this many
constexpr int32_t FINE[5] = {5600000, 12000000, 25000000, 42000000, 62000000}, LEAN[5] = {2900, 2900, 2900, 6000, 10000};  // K1's, how much finer the wave gets with every LED, 2^32 to a wave, and how far it lies over, 65536 to a round
constexpr int32_t RISE_[5] = {-210, -30, 112, 71, 30}, FALL[5] = {-190, -236, -236, -138, -40}, THIRD[5] = {0, 0, -26, -88, -150}, DOWN[5] = {170000, 170000, 170000, 89000, 8000};  // K2's, how the wave bends one way, the other way, and three ways, 256 for as much as K1 says, and how far down its point is, 4096 to an LED
constexpr int32_t PUSH[4] = {80, 1000, 1640, 2200}, CALM[4] = {256, 160, 100, 52}, ROLL[4] = {36, 24, 18, 15};  // K3's, how many waves the swell pushes it, 256 to one, how much of the wave's own bend is left, and how fast the swell rolls by
constexpr int32_t SX = 414, SY = 301;  // the swell, 64 LEDs from crest to crest and lying at a slant: how much of it goes by in half an LED across and down, 65536 to one
constexpr int32_t WRING = 48000, LOOSE = 104;  // K4's, how far round the panel is wrung where it is wrung the most, 65536 to a round, and how much the wave slackens with it, 256 for all
constexpr int32_t SWAY[5] = {96, 84, 60, 28, 13}, EASE[5] = {256, 256, 256, 200, 150};  // how far it all wanders by itself, less where the wave is fine or bends six ways, or it would flicker
constexpr int32_t TRUTH[12] = {0, 0, 0, 42, 42, 46, 152, 148, 142, 255, 250, 238}, GHOST[12] = {0, 0, 0, 74, 0, 8, 226, 16, 18, 255, 116, 100};  // from no light to all of it, for what is there and for what is not
constexpr int32_t PACE[6] = {350, 22, 24, 13, 8, 100};  // how far the crests, the point across and up, the fineness, the slant and the shade go in a step, and the swell as ROLL says, 65536 to a round
constexpr int32_t LOW_[4] = {-512, 0, 0, 0}, HIGH_[4] = {512, 1024, 768, 256};

float fineK = 0.0f, waysK = 2.0f, swellK = 0.0f, whirlK = 0.06f;  // where the Lab opens them

struct Sheet {  // both waves for one setting of the knobs
  int32_t u, v, uu, uv, vv, c, n;  // the wave, by how far across and down: once, twice and, the last two, three times
  int32_t xx, xy, yy, x, y;  // the shade
  int32_t push, way, dusk, rows[2][FRAME_W + 5], dim[FRAME_W + 5];  // the wave in this row and the one before, 65536 to one, and the shade in this one
  int16_t cs[380], sn[380];  // how far round each LED is wrung, by how far it is from the middle
};
static int16_t sine[257];
static uint8_t beat[256];
static int32_t wrung[380];
static uint8_t ink[17 * 128][3];
static uint16_t dots[FRAME_W], held[FRAME_H][FRAME_W];  // the colour of every LED in the row, and of every LED in the picture a turned knob leaves
static Sheet sheet;
static int32_t old_[4], now_[4], way_[7];
static int32_t us_ = 0, mix_ = FADE_, hold_ = 0, hush_ = 0;
static bool first = true, ask = false, kept = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t pick(const int32_t* stops, int32_t last, int32_t at) { const int32_t i = least(last, at >> 8); return stops[i] + (int32_t)(((int64_t)(stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  sine[256] = sine[0];
  for (int32_t i = 0; i < 256; i++) {  // one crest: up in a sixteenth of a wave, and slowly down
    const int32_t d = i < 16 ? i * 16 : 256 - (i - 16) * 256 / 240;
    beat[i] = (uint8_t)least(255, (d * d + d * 96) >> 8);
  }
  for (int32_t m = 0; m < 17; m++) for (int32_t i = 0; i < 128; i++) {
    const int32_t j = least(2, i / 43), f = i - j * 43, most = j < 2 ? 43 : 41;
    for (int32_t z = 0; z < 3; z++) {
      const int32_t a = TRUTH[j * 3 + z] * (most - f) + TRUTH[j * 3 + 3 + z] * f, b = GHOST[j * 3 + z] * (most - f) + GHOST[j * 3 + 3 + z] * f;
      ink[m * 128 + i][z] = (uint8_t)((a * (16 - m) + b * m) / (most * 16));
    }
  }
  us_ = 0, mix_ = FADE_, hold_ = 0, hush_ = 0, first = true, ask = false;
  for (int32_t i = 0; i < 380; i++) wrung[i] = (int32_t)((int64_t)WRING * i * 64 / (i * 64 + 3600));  // by how far off the middle, half of it 30 LEDs out
  for (int32_t i = 0; i < 7; i++) way_[i] = (int32_t)(esp_random() >> 16);
}

static void step(const int32_t* want) {
  const int32_t slow = mix_ < FADE_ ? 2 : 0;  // all of it goes slower while a knob is turned, or what the knob does on top would flicker
  for (int32_t i = 0; i < 7; i++) way_[i] = (way_[i] + ((i < 6 ? PACE[i] : pick(ROLL, 2, now_[2])) >> slow)) & 65535;
  if (mix_ < FADE_) mix_++;
  if (mix_ == FADE_) {
    bool far = false;
    for (int32_t i = 0; i < 4; i++) old_[i] = now_[i], far = far || want[i] != now_[i];
    if (far) { mix_ = 1, kept = false; for (int32_t i = 0; i < 4; i++) now_[i] = want[i]; }
  }
  if (ask && !hold_) ask = false, hold_ = 120;
  if (hold_) hold_--;
  hush_ = clip(hush_ + (hold_ > 50 ? 20 : -6), 0, 256);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&fineK, &waysK, &swellK, &whirlK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) old_[i] = now_[i] = want[i];
  }
  first = false;
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

// A wave that bends so much along the slant and so much across it: what goes with x times x, x times y and y times y
static void bend(int64_t* to, int64_t fine, int32_t rise, int32_t fall, int32_t turn) {
  const int32_t c = wave(turn + 16384), n = wave(turn), cc = (c * c) >> 14, cn = (c * n) >> 14, nn = (n * n) >> 14;
  to[0] = (fine * ((rise * cc + fall * nn) >> 8)) >> 14, to[1] = (fine * (((rise - fall) * 2 * cn) >> 8)) >> 14, to[2] = (fine * ((rise * nn + fall * cc) >> 8)) >> 14;
}

// Both waves for one setting of the knobs, worked out from where the panel is wrung: six LEDs above its middle. There they stand still, and the rest slides when the point does
static void lay(Sheet& l, const int32_t* k) {
  const int32_t sway = (pick(SWAY, 3, k[0] + 512) * pick(EASE, 3, k[1])) >> 8, calm = (pick(CALM, 2, k[2]) * (65536 - LOOSE * k[3])) >> 15, turn = pick(LEAN, 3, k[0] + 512) + ((wave(way_[4]) * sway) >> 8);
  const int64_t fine = (int64_t)pick(FINE, 3, k[0] + 512) * calm * (106496 + ((wave(way_[3]) * sway) >> 6)) / 54525952;
  const int64_t p = (wave(way_[1]) * sway) >> 4, q = pick(DOWN, 3, k[1]) + ((wave(way_[2]) * sway) >> 4), far = (p * p - q * q) >> 12, both = (p * q) >> 12;  // the point, 4096 to an LED
  int64_t w[3], f[3];
  bend(w, fine, pick(RISE_, 3, k[1]), pick(FALL, 3, k[1]), turn), bend(f, 1800000, 180, -180, turn + 8192);
  const int64_t deep = (fine * pick(THIRD, 3, k[1])) >> 8, d3 = deep >= 0 ? deep / 48 : -((47 - deep) / 48), c = (d3 * wave(turn * 3 + 16384)) >> 14, n = (d3 * wave(turn * 3)) >> 14;
  l.u = (int32_t)((((-2 * w[0] * p - w[1] * q) >> 12) + ((3 * (c * far + 2 * n * both)) >> 12)) >> 16), l.v = (int32_t)((((-w[1] * p - 2 * w[2] * q) >> 12) + ((3 * (n * far - 2 * c * both)) >> 12)) >> 16);
  l.uu = (int32_t)((w[0] - ((3 * (c * p + n * q)) >> 12)) >> 10), l.uv = (int32_t)((w[1] + ((6 * (c * q - n * p)) >> 12)) >> 10), l.vv = (int32_t)((w[2] + ((3 * (c * p + n * q)) >> 12)) >> 10);
  l.c = (int32_t)(c >> 4), l.n = (int32_t)(n >> 4);
  l.xx = (int32_t)(f[0] >> 10), l.xy = (int32_t)(f[1] >> 10), l.yy = (int32_t)(f[2] >> 10), l.x = (int32_t)((-2 * f[0] * p - f[1] * q) >> 28), l.y = (int32_t)((-f[1] * p - 2 * f[2] * q) >> 28);
  l.push = pick(PUSH, 2, k[2]);
  const int32_t swell = (wave(way_[6]) * l.push) >> 6;
  l.way = way_[0] - swell, l.dusk = way_[5] - (swell >> 3);
  for (int32_t i = 0; i < 380; i++) { const int32_t at = (wrung[i] * k[3]) >> 8; l.cs[i] = (int16_t)wave(at + 16384), l.sn[i] = (int16_t)wave(at); }
}

// The colour of every LED in row j. Row -1 is only for row 0 to be measured against
static void read(Sheet& l, int32_t j, uint16_t* dot) {
  const int32_t keep = 256 - hush_, Y = j * 2 - 115, YY = Y * Y, u0 = l.u, v0 = l.v, uu = l.uu, uv = l.uv, vv = l.vv, c = l.c, n = l.n, push = l.push, way = l.way, roll = SY * Y + way_[6];
  const int32_t xx = l.xx, xy = l.xy, yy = l.yy, x0 = l.x, y0 = l.y, dusk = l.dusk;
  int32_t *here = l.rows[j & 1], *last = l.rows[~j & 1], *dim = l.dim;
  for (int32_t i = 0; i < 69; i += 2) {  // the wave in every other column, from three to the left of the panel to two past it
    const int32_t X = i * 2 - 69, rr = X * X + YY, k = rr >> 6, r = rr & 63, C = l.cs[k] + (((l.cs[k + 1] - l.cs[k]) * r) >> 6), N = l.sn[k] + (((l.sn[k + 1] - l.sn[k]) * r) >> 6);
    const int32_t u = (C * X - N * Y) >> 9, v = (N * X + C * Y) >> 9;  // where this LED is once the panel is wrung, 64 to an LED
    const int32_t g = u0 + (((uu + ((c * u + 3 * n * v) >> 12)) * u + (uv - ((3 * c * v) >> 12)) * v) >> 12), h = v0 + (((vv - ((n * v) >> 12)) * v) >> 12);
    const int32_t swell = (wave(SX * X + roll) * push) >> 6;
    here[i] = ((g * u + h * v) >> 6) + swell;  // 65536 to a wave, and all of them counted
    dim[i] = (((x0 + ((xx * u + xy * v) >> 12)) * u + (y0 + ((yy * v) >> 12)) * v) >> 6) + (swell >> 3);  // the shade goes along with it all
  }
  here += 3, last += 3, dim += 3;
  for (int32_t x = 0; x < FRAME_W; x++) {
    if (!(x & 1)) here[x] = (9 * (here[x - 1] + here[x + 1]) - here[x - 3] - here[x + 3]) >> 4, dim[x] = (dim[x - 1] + dim[x + 1]) >> 1;  // the columns between lie on a curve through the four nearest
    if (j < 0) continue;
    const int32_t at = here[x], a = size(at - here[x - 1]), b = size(at - last[x]), m = clip(((a > b ? a : b) - 31744) >> 7, 0, 16);  // more than half a wave from one LED to the next is more than they can show
    const int32_t sh = ((dim[x] + dusk) >> 8) & 255, k = m ? (m * keep + (16 - m) * 256) >> 4 : 256;
    dot[x] = (uint16_t)(m * 128 + least(127, ((60 * 256 + (beat[((at + way) >> 8) & 255] - 60) * k) * (256 - ((sh * 184) >> 8))) >> 17));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const bool two = mix_ < FADE_;
  if (two && !kept) {  // the picture a turned knob leaves is worked out once and held while it goes
    lay(sheet, old_);
    for (int32_t y = -1; y < FRAME_H; y++) read(sheet, y, held[y < 0 ? 0 : y]);
    kept = true;
  }
  lay(sheet, now_);
  read(sheet, -1, dots);
  for (int32_t y = 0; y < FRAME_H; y++) {
    read(sheet, y, dots);
    if (!two) {
      for (int32_t x = 0; x < FRAME_W; x++) { const uint8_t* const p = ink[dots[x]]; PFCanvas::setPixel(x, y, p[0], p[1], p[2]); }
      continue;
    }
    const int32_t z = FADE_ - mix_;
    for (int32_t x = 0; x < FRAME_W; x++) {
      const uint8_t *const p = ink[held[y][x]], *const q = ink[dots[x]];
      PFCanvas::setPixel(x, y, (p[0] * z + q[0] * mix_) / FADE_, (p[1] * z + q[1] * mix_) / FADE_, (p[2] * z + q[2] * mix_) / FADE_);
    }
  }
  PFCanvas::present();
}
}  // namespace FoldingFrequency
