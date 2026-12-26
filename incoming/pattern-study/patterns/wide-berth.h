// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wide Berth
// Author:  patternflow-lab
// Lineage: original, pattern round 714; a dark way between lines that make room for it; the river and its banks, new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/wide-berth.js (the JavaScript is the source of truth)
//
// The device's copy of Wide Berth, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs and seven slow angles. A frame
// first works out where the two banks are on each of 130 rows, with five
// sines. Then on each row every band, four where it opens and six at most,
// takes three sines, a division or two and the 5 to 20 LEDs it covers, at five
// multiplies and a look-up each. The tables of 256 colours are mixed again
// only while the fourth knob turns. Nothing here is a float but the knobs, and
// nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WideBerth {
const char* NAME = "Wide Berth";
const char* const KNOB_LABELS[4] = {"Part", "Banks", "Bend", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t N = 6, OPEN_ = 2048;  // how many bands at most, and half the width of the river where the first knob opens, 256ths of an LED
constexpr int32_t FROM[9] = {4, 0, 2, 5, 1, 3, 3, 5, 1};  // the bands from the water outwards, by when the second knob brings them in: those on the left bank, those on the right, and those on the right where the odd one, 3, is next to the water
constexpr int32_t COUNT[5] = {256, 512, 1024, 1280, 1536};  // how many there are, 256ths, at five places of that knob
constexpr uint32_t GO[7] = {2500000, 1890000, 1190000, 3150000, 4030000, 2230000, 980000};  // how far each slow angle turns in a tick, 2^32 to a turn: three for the way of the river, one for its width, two for the light on its banks and one for the light on the odd one
// A band, from unlit to lit, at nine places of the fourth knob, and the one that is not like the others. The panel makes them stronger than they are here.
constexpr uint32_t INK[9][5] = {
  {0x000000, 0x6e3d00, 0xbc7200, 0xe1ab4b, 0xf0da89},
  {0x000000, 0x561825, 0x965600, 0xcd9b47, 0xeccc7b},
  {0x000000, 0x121d47, 0x005b60, 0x308b71, 0x7eba8b},
  {0x000000, 0x201657, 0x21538c, 0x008897, 0x76c7b1},
  {0x000000, 0x321560, 0x2a479e, 0x2b8fbc, 0x6fd0cc},
  {0x000000, 0x3a1664, 0x38319e, 0x4d6fc3, 0x81b5da},
  {0x000000, 0x3a1569, 0x44269f, 0x5f48bf, 0x9ea3de},
  {0x000000, 0x43166a, 0x5f24a2, 0x8244c2, 0xc2a2e0},
  {0x000000, 0x491770, 0x7627a0, 0xa342bb, 0xe5a6be},
};
constexpr uint32_t ODD[9][5] = {
  {0x000000, 0x1e0f4f, 0x442184, 0x6532a3, 0x9d62c5},
  {0x000000, 0x3a1344, 0x701e48, 0xa23d5b, 0xd1786e},
  {0x000000, 0x461a33, 0x8b4b37, 0xca924a, 0xeac576},
  {0x000000, 0x421336, 0x944045, 0xd0864d, 0xe8c270},
  {0x000000, 0x3d0f3f, 0x98304f, 0xd8734a, 0xf0c06c},
  {0x000000, 0x40133b, 0x9a3e50, 0xd4804f, 0xe8c16d},
  {0x000000, 0x441a38, 0x9d4e44, 0xd28d4f, 0xe9c574},
  {0x000000, 0x482135, 0x9a5a3c, 0xd19651, 0xebc97a},
  {0x000000, 0x412300, 0x8e6100, 0xd2a34f, 0xedd081},
};
constexpr int32_t PLACE[9] = {0, 102, 118, 192, 256, 320, 384, 448, 512};  // where on the fourth knob's turn those nine are; amber gives way to sea green quickly, since what lies between them is lime
constexpr int32_t PART[5] = {512, 1152, 2048, 3328, 4864};  // half the width of the river, 256ths of an LED, at five places of the first knob
constexpr int32_t WIND[5] = {0, 5200, 11500, 11500, 7000}, TURN[5] = {0, 1500, 5000, 12000, 22000}, VARY[5] = {16, 90, 160, 180, 180};  // how far the long bends and the short ones go, Q14, and how much the width comes and goes, at five places of the third

float partK = 0.0f, banksK = 2.0f, bendK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static int32_t bank[2][H_ + 2];  // where the two banks are on each row, from the one above the panel to the one below, 256ths of an LED
static uint32_t col[256], odd[256];  // the colours of a band by how much light there is, and of the one that is not like the others
static int16_t SIN[1025], LONG_[1025];
static int32_t swing[H_ + 2];  // how far the river is from the middle there, at the width it opens at
static uint32_t ph[7];
static int32_t k_[4], want[4], acc, breath_, push_, dyed;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// the long side of a right angle
static inline int32_t hyp(int32_t a, int32_t b) { return a > b ? (a * LONG_[(b * 1024) / a]) >> 14 : b ? (b * LONG_[(a * 1024) / b]) >> 14 : 0; }
// what a table of five says at place k, 256ths of a step
static int32_t pick(const int32_t* T, int32_t k) {
  const int32_t i = imin(3, k >> 8);
  return mix(T[i], T[i + 1], k - i * 256);
}
// the 256 steps of a band, unlit to lit, for where the fourth knob is
static void dye(const uint32_t (*S)[5], int32_t k, uint32_t* out) {
  int32_t n = 0;
  while (n < 7 && k + 256 >= PLACE[n + 1]) n++;
  const int32_t u = ((k + 256 - PLACE[n]) * 256) / (PLACE[n + 1] - PLACE[n]);
  for (int32_t j = 0; j < 4; j++) {
    int32_t p[3], d[3];
    for (int32_t b = 0; b < 3; b++) {
      p[b] = mix((S[n][j] >> (b * 8)) & 255, (S[n + 1][j] >> (b * 8)) & 255, u);
      d[b] = mix((S[n][j + 1] >> (b * 8)) & 255, (S[n + 1][j + 1] >> (b * 8)) & 255, u) - p[b];
    }
    for (int32_t f = 0; f < 64; f++)
      out[j * 64 + f] = ((uint32_t)(p[2] + ((d[2] * f) >> 6)) << 16) | ((uint32_t)(p[1] + ((d[1] * f) >> 6)) << 8) | (uint32_t)(p[0] + ((d[0] * f) >> 6));
  }
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0, r = 16384; i <= 1024; i++) {  // the root of one and a square, Q14
    while ((r + 1) * (r + 1) <= 268435456 + i * i * 256) r++;
    LONG_[i] = (int16_t)r;
  }
  first = true, dyed = 999, acc = breath_ = push_ = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 7; i++) ph[i] += GO[i];
  // a tap makes the river spring wide, and it swings back
  push_ -= ((breath_ * 149) >> 16) + ((push_ * 13) >> 9);
  breath_ = clip(breath_ + push_, -46000, 76800);
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&partK, &banksK, &bendK, &tintK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    uint32_t r = esp_random();
    if (!r) r = 1;
    for (int32_t i = 0; i < 7; i++) r ^= r << 13, r ^= r >> 17, r ^= r << 5, ph[i] = r;
    ph[6] = 923417968u + (r >> 5);  // the odd band opens away from the water
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) push_ = 3900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (dyed != k_[3]) dyed = k_[3], dye(INK, dyed, col), dye(ODD, dyed, odd);
  const int32_t wide = imin(5300, (pick(PART, (k_[0] + 256) * 2) * (256 + ((breath_ * 3) >> 10))) >> 8), bend = (k_[2] + 256) * 2, a = pick(WIND, bend), b = pick(TURN, bend), vary = (pick(VARY, bend) * imax(40, 256 - ((wide * 3) >> 6))) >> 8, count = pick(COUNT, k_[1]), reach = 6700 - ((imax(0, count - 1024) * 3) >> 1);
  // Where the banks are on every row. The river winds by a long bend and two short ones that go by at their own pace, so it is
  // never the same way twice, and however far it swings there is room left for a bank on either side.
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 16), p4 = (int32_t)(ph[4] >> 16), p5 = (int32_t)(ph[5] >> 16);
  for (int32_t y = -1; y <= H_; y++) {
    const int32_t w = imin(5600, (wide * (256 + ((vary * ((sin14(y * 610 + p3) >> 1) + (sin14(y * 1130 - p2 + 9000) >> 1))) >> 14))) >> 8);
    const int32_t far = clip((((a * sin14(y * 350 + p0)) >> 14) * 3 + ((b * sin14(y * 790 + p1)) >> 14) * 3 + ((b * sin14(y * 1270 - p2)) >> 14)) >> 2, -24576, 24576);
    const int32_t way = far - ((((((far * far) >> 14) * far) >> 14) * 2427) >> 14);  // eased, so that it slows down where it can go no further
    const int32_t mid = 8064 + (((reach - w) * way) >> 14);
    bank[0][y + 1] = mid - w, bank[1][y + 1] = mid + w, swing[y + 1] = ((6700 - OPEN_) * way) >> 14;
  }

  // A band is sharp on the side of the river and fades away from it, and goes dark before the next one starts. They crowd
  // together where the river comes close and fan out where it goes away, but by the width it opens at, so that turning the first
  // knob moves them and leaves them as broad as they were.
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t side = 0; side < 2; side++) {
      const int32_t* const B = bank[side];
      const int32_t edge = B[y + 1], room = 8064 - OPEN_ + (side ? -swing[y + 1] : swing[y + 1]), slant = imin(640, hyp(256, iabs(B[y + 2] - B[y]) >> 1));
      const int32_t many = clip(count - 256 * side, 0, 256) + clip(count - 512 - 256 * side, 0, 256) + clip(count - 1024 - 256 * side, 0, 256);
      if (many <= 0) continue;
      const int32_t pitch = clip((room - 256) * 256 / many, 1500, 4300);
      // The light on the odd band comes and goes more slowly than on the others. Three times out of four it is behind the one next to
      // the water, and the fourth time it is in front, and that one stands aside for it.
      const uint32_t turn = ph[6] + (uint32_t)y * 6242685u;
      const int32_t glow = imin(256, 156 + ((sin14((int32_t)((turn >> 14) & 65535) - 16384) * 112) >> 14)), row = side ? (turn >> 30 == 3 ? 6 : 3) : 0;
      int32_t from = 0;
      for (int32_t i = 0; i < 3; i++) {
        const int32_t n = FROM[row + i], here = clip(count - 256 * n, 0, 256);
        if (here <= 0) continue;
        const bool mine = n == 3;
        const int32_t next = from + (row == 6 && mine ? (((1950 * here) >> 8) * ((glow * glow) >> 8)) >> 8 : ((pitch * here) >> 8) + ((sin14(y * 480 + p4 + n * 15000) * pitch) >> 17));
        // the light on it comes and goes along the edge, and where there is more of it it reaches further from the edge
        const int32_t lamp = clip(150 + ((sin14(y * 520 + p4 + n * 23000) * 122 + sin14(y * 830 - p5 + n * 39000) * 84) >> 14), 0, 256);
        int32_t light = mix(n < 2 || n > 3 ? 100 : 44, 256, (((lamp * lamp) >> 8) * (768 - 2 * lamp)) >> 8);
        if (mine) light = (((glow * glow) >> 8) * imin(256, imin(y, H_ - 1 - y) * 14)) >> 8;  // and it is dark where it runs off the panel
        const int32_t full = (light * here * (mine ? 225 : 256)) >> 16;
        const int32_t len = imax(440, imin(((mine ? 1700 : 3500) * (170 + ((light * 170) >> 8)) * slant) >> 16, next - from - 420)), inv = 4194304 / len;
        const uint32_t* const C = mine ? odd : col;
        const int32_t at = side ? edge + from : edge - from, soft = 65536 / slant;
        const int32_t x0 = imax(0, (side ? at - 200 : at - len + 255) >> 8), x1 = imin(W_ - 1, (side ? at + len : at + 200) >> 8);
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t e = side ? x * 256 - at : at - x * 256, q = 256 - ((imax(0, e) * inv) >> 14), lit = (((full * q) >> 8) * q) >> 8, f = clip(((e + 128) * soft) >> 8, 0, 256);
          if (f <= 0 || lit <= 6) continue;
          const uint32_t p = C[imin(255, lit)];
          PFCanvas::setPixel(x, y, (uint8_t)(((p >> 16) * f) >> 8), (uint8_t)((((p >> 8) & 255) * f) >> 8), (uint8_t)(((p & 255) * f) >> 8));
        }
        from = row == 6 && mine ? next : imax(from + 500, next);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace WideBerth
