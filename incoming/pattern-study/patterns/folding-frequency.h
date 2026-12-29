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
// Cost. A wave is a whole number that comes round to nothing at 2^32, so a crest
// is an overflow and nothing has to be taken off it. A row needs about seventy
// multiplications in 64 bits for the wave and the shade together, and an LED
// after that is twenty in 32 bits and four looks into a table: the swell and how
// steep it is there, the wave on top of it, how fine that is each way, the shade
// and the colour. Only while a knob turns are there two pictures to work out,
// the one it leaves and the one it goes to.
//
// Only the knobs are floats, and libm is never called. Tables are 7 KB.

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
const char* const KNOB_LABELS[4] = {"Fine", "Ways", "Swell", "Turn"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t STEP = 16667, FADE_ = 22;  // sixty steps a second, and a turned knob comes in over this many
constexpr int32_t FINE[5] = {5600000, 11200000, 22400000, 42000000, 72000000};  // K1's, how much finer the wave gets with every LED, 2^32 to a wave
constexpr int32_t RISE_[4] = {230, 256, 112, 30}, FALL[4] = {180, -8, -236, -40}, THIRD[4] = {0, 0, 26, 110};  // K2's, how the wave bends one way, the other way, and three ways, 256 for as much as K1 says
constexpr int32_t PUSH[4] = {80, 480, 1060, 1664}, ROLL[4] = {36, 24, 17, 13};  // K3's, how many waves the swell pushes it, 256 to one, and how fast the swell rolls by
constexpr int32_t TURN[3] = {-7000, 2900, 16384}, ACROSS[3] = {20000, 0, -130000}, DOWN[3] = {130000, 146000, 40000};  // K4's, the slant, 65536 to a round, and where the point is from the middle of the panel, 4096 to an LED
constexpr int32_t SWAY[5] = {96, 84, 60, 28, 13};  // how far it all wanders by itself, less where the wave is fine, or it would flicker
constexpr int32_t TRUTH[12] = {0, 0, 0, 42, 42, 46, 152, 148, 142, 255, 250, 238}, GHOST[12] = {0, 0, 0, 74, 0, 8, 226, 16, 18, 255, 116, 100};  // from no light to all of it, for what is there and for what is not
constexpr int32_t PACE[6] = {350, 16, 17, 10, 7, 100};  // how far the crests, the point across and up, the fineness, the slant and the shade go in a step, and the swell as ROLL says, 65536 to a round
constexpr int32_t LOW_[4] = {-512, 0, 0, -256}, HIGH_[4] = {512, 768, 768, 256};

float fineK = 0.0f, waysK = 2.0f, swellK = 0.0f, turnK = 0.06f;  // where the Lab opens them

struct Bend { int64_t a, b, d, kc, kn; int32_t x, y; };  // what goes with x times x, x times y and y times y, then the third powers, and where its point is
struct Sheet {  // both waves for one setting of the knobs
  Bend wave, fold;
  int64_t line[2][6];  // this row and the next
  int32_t push, at, shadeAt, done;
};
static int16_t sine[257];
static uint8_t beat[256];
static uint8_t ink[17 * 128][3];
static uint16_t dots[2][FRAME_W];  // the colour of every LED in the row, for either sheet
static Sheet sheet[2];
static int32_t old_[4], now_[4], way_[7];
static int32_t us_ = 0, mix_ = FADE_, hold_ = 0, hush_ = 0;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t pick(const int32_t* stops, int32_t last, int32_t at) { const int32_t i = least(last, at >> 8); return stops[i] + (int32_t)(((int64_t)(stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one
static inline int32_t times(int32_t a, int32_t b) { return (int32_t)((uint32_t)a * (uint32_t)b); }  // round and round 2^32
static inline int32_t plus(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }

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
  for (int32_t i = 0; i < 7; i++) way_[i] = (int32_t)(esp_random() >> 16);
}

static void step(const int32_t* want) {
  const int32_t slow = mix_ < FADE_ ? 2 : 0;  // all of it goes slower while a knob is turned, or what the knob does on top would flicker
  for (int32_t i = 0; i < 7; i++) way_[i] = (way_[i] + ((i < 6 ? PACE[i] : pick(ROLL, 2, now_[2])) >> slow)) & 65535;
  if (mix_ < FADE_) mix_++;
  if (mix_ == FADE_) {
    bool far = false;
    for (int32_t i = 0; i < 4; i++) old_[i] = now_[i], far = far || want[i] != now_[i];
    if (far) { mix_ = 1; for (int32_t i = 0; i < 4; i++) now_[i] = want[i]; }
  }
  if (ask && !hold_) ask = false, hold_ = 120;
  if (hold_) hold_--;
  hush_ = clip(hush_ + (hold_ > 50 ? 20 : -6), 0, 256);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&fineK, &waysK, &swellK, &turnK};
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

// A wave that bends so much along the slant and so much across it
static void bend(Bend& to, int64_t fine, int32_t rise, int32_t fall, int32_t turn) {
  const int32_t c = wave(turn + 16384), n = wave(turn), cc = (c * c) >> 14, cn = (c * n) >> 14, nn = (n * n) >> 14;
  to.a = (fine * ((rise * cc + fall * nn) >> 8)) >> 14, to.b = (fine * (((rise - fall) * 2 * cn) >> 8)) >> 14, to.d = (fine * ((rise * nn + fall * cc) >> 8)) >> 14;
}

// One row of LEDs: the wave along it, as what to add up for the first, second and third power of the way across
static void row(const Bend& l, int32_t j, int64_t* out) {
  const int64_t w = 4294967295u / (uint32_t)(65536 + (j - 90) * 150), E = ((-63 * w) >> 5) - l.x, v = (((j * 2 - 127) * w) >> 5) - l.y, vv = (v * v) >> 12, s2 = (w * w) >> 16;
  const int64_t F2 = l.a - ((3 * l.kn * v) >> 12), F1 = ((l.b * v) >> 12) - ((3 * l.kc * vv) >> 12), F0 = (((l.d + ((l.kn * v) >> 12)) >> 8) * vv) >> 4;
  const int64_t kE = (l.kc * E) >> 12;
  out[3] = (l.kc * ((s2 * w) >> 17)) >> 15;
  out[2] = ((3 * kE + F2) * s2) >> 16;
  out[1] = (((((3 * kE + 2 * F2) * E >> 12) + F1) >> 8) * w) >> 8;
  out[0] = (((((((kE + F2) * E) >> 12) + F1) >> 10) * E) >> 2) + F0;
}

// The swell along the same row, which lies still under it all, 48 LEDs from crest to crest
static void swell(int32_t j, int64_t* out) {
  const int64_t w = 4294967295u / (uint32_t)(65536 + (j - 90) * 150);
  out[0] = ((13255 * ((-63 * w) >> 5) + 9630 * (((j * 2 - 127) * w) >> 5)) >> 14) * 21845, out[1] = (13255 * w * 21845) >> 18;
}

// Both waves for one setting of the knobs: what each row of LEDs needs to know of them
static void lay(Sheet& l, const int32_t* k) {
  const int32_t sway = pick(SWAY, 3, k[0] + 512), turn = pick(TURN, 1, k[3] + 256) + ((wave(way_[4]) * sway) >> 8);
  const int64_t fine = (int64_t)pick(FINE, 3, k[0] + 512) * (106496 + ((wave(way_[3]) * sway) >> 6)) / 106496, deep = fine * pick(THIRD, 2, k[1]) / (256 * 48);
  bend(l.wave, fine, pick(RISE_, 2, k[1]), pick(FALL, 2, k[1]), turn);
  l.wave.kc = (deep * wave(turn * 3 + 16384)) >> 14, l.wave.kn = (deep * wave(turn * 3)) >> 14;
  l.wave.x = pick(ACROSS, 1, k[3] + 256) + ((wave(way_[1]) * sway) >> 4), l.wave.y = pick(DOWN, 1, k[3] + 256) + ((wave(way_[2]) * sway) >> 4);
  l.push = pick(PUSH, 2, k[2]);
  bend(l.fold, 1800000, 180, -180, turn + 8192);
  l.fold.kc = l.fold.kn = 0, l.fold.x = l.wave.x >> 1, l.fold.y = l.wave.y >> 1;
  int64_t o[6];
  row(l.wave, 64, o), swell(64, o + 4), l.at = (int32_t)(o[0] + o[1] * 32 + o[2] * 1024 + o[3] * 32768 + (int64_t)wave((int32_t)((o[4] + o[5] * 32) >> 16) + way_[6]) * l.push * 1024);  // both are counted from the middle of the panel, so it is the rest that slides when the point does
  row(l.fold, 64, o), l.shadeAt = (int32_t)(o[0] + o[1] * 32 + o[2] * 1024);
  l.done = -1;
}

// The colour of every LED in row j
static void read(Sheet& l, int32_t j, uint16_t* dot) {
  const int32_t keep = 256 - hush_, push = l.push * 1024;
  int64_t *L = l.line[j & 1], *N = l.line[~j & 1], q[4];
  if (l.done != j) row(l.wave, j, L), swell(j, L + 4);
  row(l.wave, j + 1, N), swell(j + 1, N + 4), l.done = j + 1;
  row(l.fold, j, q);
  const int32_t p0 = plus((int32_t)(L[0] - l.at), times(way_[0], 65536)), p1 = (int32_t)L[1], p2 = (int32_t)L[2], p3 = (int32_t)L[3];
  const int32_t q0 = plus((int32_t)(q[0] - l.shadeAt), times(way_[5], 65536)), q1 = (int32_t)q[1], q2 = (int32_t)q[2];
  // How much of a wave goes by from one LED to the next, 4096 to a wave
  const int32_t g0 = (int32_t)(L[1] >> 20), g1 = (int32_t)(L[2] >> 15), g2 = (int32_t)((L[3] * 3) >> 12);
  const int32_t h0 = (int32_t)((N[0] - L[0]) >> 20), h1 = (int32_t)((N[1] - L[1]) >> 16), h2 = (int32_t)((N[2] - L[2]) >> 12), h3 = (int32_t)((N[3] - L[3]) >> 8);
  const int32_t t0 = (int32_t)L[4], t1 = (int32_t)L[5];  // and how much of that is the swell's, which is steepest where it is halfway up
  const int64_t up = (int64_t)l.push * 6434;
  const int32_t k1 = (int32_t)((up * L[5]) >> 38), k2 = (int32_t)((up * (N[4] - L[4] + (N[5] - L[5]) * 32)) >> 38);
  for (int32_t x = 0; x < FRAME_W; x++) {
    const int32_t at = (int32_t)((uint32_t)plus(times(t1, x), t0) >> 16) + way_[6], n = wave(at + 16384);
    const uint32_t ph = (uint32_t)plus(plus(times(plus(times(plus(times(p3, x), p2), x), p1), x), p0), times(wave(at), push)) >> 24, sh = (uint32_t)plus(times(plus(times(q2, x), q1), x), q0) >> 24;
    const int32_t gx = ((((g2 * x) >> 4) + g1) * x >> 4) + g0 + ((k1 * n) >> 14), gy = ((((((h3 * x) >> 4) + h2) * x >> 4) + h1) * x >> 4) + h0 + ((k2 * n) >> 14);
    const int32_t ax = size(gx), ay = size(gy), m = clip(((ax > ay ? ax : ay) - 1984) >> 3, 0, 16), c = m ? (m * keep + (16 - m) * 256) >> 4 : 256;
    dot[x] = (uint16_t)(m * 128 + least(127, ((60 * 256 + (beat[ph] - 60) * c) * (256 - ((int32_t)(sh * 184) >> 8))) >> 17));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const bool two = mix_ < FADE_;
  lay(sheet[0], two ? old_ : now_);
  if (two) lay(sheet[1], now_);
  for (int32_t y = 0; y < FRAME_H; y++) {
    read(sheet[0], y, dots[0]);
    if (!two) {
      for (int32_t x = 0; x < FRAME_W; x++) { const uint8_t* const p = ink[dots[0][x]]; PFCanvas::setPixel(x, y, p[0], p[1], p[2]); }
      continue;
    }
    read(sheet[1], y, dots[1]);
    const int32_t z = FADE_ - mix_;
    for (int32_t x = 0; x < FRAME_W; x++) {
      const uint8_t *const p = ink[dots[0][x]], *const q = ink[dots[1][x]];
      PFCanvas::setPixel(x, y, (p[0] * z + q[0] * mix_) / FADE_, (p[1] * z + q[1] * mix_) / FADE_, (p[2] * z + q[2] * mix_) / FADE_);
    }
  }
  PFCanvas::present();
}
}  // namespace FoldingFrequency
