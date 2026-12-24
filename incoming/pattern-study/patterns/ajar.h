// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ajar
// Author:  patternflow-lab
// Lineage: original, pattern round 689; one slow height field cut into terraces, each LED shaded by how far it is from its own sheet's edge and from the next one, which is its height over the slope
// Twin:    incoming/pattern-study/patterns/ajar.js (the JavaScript is the source of truth)
//
// The device's copy of Ajar, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The ground is worked out at every fourth LED,
// 561 places, from three tables along the opening and one across it, some
// fifteen multiplies and one look at the sine each. The 1,584 places between
// those come off a curve with one multiply and shifts. A frame then takes the
// panel two LEDs by two, 2,048 cells. How steep the ground is and how much
// light there is are worked out once for the four. Where all four are of one
// sheet, which is most of the panel, so are the sheet's colours, and a cell the
// light does not reach is passed over. An LED is then some ten multiplies and
// three looks into tables. There is no division in the loops; the few in a
// frame are for the sheets' colours. The ground is 8.6 KB from PFMem and the
// tables are 12.6 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Ajar {
const char* NAME = "Ajar";
const char* const KNOB_LABELS[4] = {"Bend", "Sheets", "Open", "Reach"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, GW = 33, GH = 65, N = GW * GH;  // the ground is worked out at every other LED
constexpr int32_t TICK = 16667;                                    // microseconds, 60 ticks a second
constexpr int32_t LAYERS = 16, ALONG = 146;                        // more sheets than are ever lit; places along the opening, 128 apart
constexpr int32_t WIDE = 9000;                                     // a gentle slope is shaded as if it were this steep, so that no sheet lies flat and black
// the light underneath, from the side of the opening to the middle of it, and the sheets, from the lowest up; the last is the dark of the room
static const uint32_t DEEP_[5] = {0xff5848, 0xff7850, 0xff9c60, 0xffc080, 0xffe0c0};
static const uint32_t PAPER_[6] = {0xff5058, 0xf04088, 0xc83cc8, 0x8044f4, 0x4058ff, 0x1c4cc0};
// how far the clocks go in a tick, 2^32 to a turn: two for the bends, two for which side is steep, two for how far it stands open, two for where the light is, one for the glow that passes from sheet to sheet and one for their colours
static const int32_t PACE[10] = {1031600, -744700, 1150700, -843000, 535400, 600500, 262000, 801000, 1420300, 391700};

float bendK = 0.0f, sheetsK = 2.0f, openK = 0.0f, reachK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
static int32_t SIDE[258];  // how high the ground lies to the side of the middle of the opening: a valley with a round floor
static uint16_t PER[1024];  // how many LEDs there are to a sheet, by how steep the ground is
static uint8_t FIRM[256], FACE[256];  // and how plain the edge and the sheet are there
// by sixteenths of an LED: the light on a sheet away from its edge, the shadow the next one throws on it, and the edge itself, which comes up over two LEDs
static uint16_t FALL_[256], SHADE_[256], EDGE_[256];
static uint32_t CORE[256];
static uint8_t FOLD_[256];  // one more sheet lies in the opening itself, thin enough to see through: how much light it takes, by how far down the ground is
static uint16_t PART_[256];  // each sheet but the first is lit along a part of its length, and is lost in the dark along the rest
static uint32_t hue_[256];  // this frame's CORE and how much light it has, by how far down the ground is
static int16_t lid_[256];
static uint8_t lip_[256], gilt_[256];
static uint32_t body[LAYERS + 1], rim[LAYERS + 1];
static int32_t* h = nullptr;  // the ground, 4096 to a sheet
static int16_t mid_[ALONG], skew[ALONG], bed[ALONG], wide_[GW];  // along the opening: where across it the middle lies, how much steeper one side is than the other, how high the floor is; and the light across the panel
static uint32_t ph[10];
static int32_t lit[LAYERS], want[4], is_[4];  // where the knobs are and where the picture has them, Q8
static int32_t acc = 0, gust = 0, puff = 0, tide = 0, floor_ = 0, over = 512, lamp = 1024, a1 = 0, a2 = 0, f2 = 0, many = 256, deep = 0, bowl = 0;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t clockSin(int32_t k) { return sin16((int32_t)(ph[k] >> 16)); }
static int32_t ease(int32_t v) { return v <= 0 ? 0 : v >= 256 ? 256 : (v * v * (768 - 2 * v)) >> 16; }
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
// a colour between two, 256 to the whole way
static uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  uint32_t c = 0;
  for (int32_t s = 16; s >= 0; s -= 8) c = c << 8 | (((a >> s) & 255) * (uint32_t)(256 - t) + ((b >> s) & 255) * (uint32_t)t) >> 8;
  return c;
}
static uint32_t pot(const uint32_t* P, int32_t n, int32_t v) {
  const int32_t k = clip(v >> 8, 0, n - 2);
  return blend(P[k], P[k + 1], clip(v - k * 256, 0, 256));
}

// whether any of it would be seen
static bool bright(uint32_t c) { return (c >> 16) > 15 || ((c >> 8) & 255) > 15 || (c & 255) > 15; }

static void readKnobs() {
  want[0] = clip(PFMath::ifloor(bendK * 256.0f), -256, 256);
  want[1] = clip(PFMath::ifloor(sheetsK * 256.0f), 0, 1024);
  want[2] = clip(PFMath::ifloor(openK * 256.0f), -256, 256);
  want[3] = clip(PFMath::ifloor(reachK * 256.0f), -256, 256);
}
// the knobs are followed over half a second
static void follow(int32_t by) {
  int32_t moved = 0;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = clip(want[i] - is_[i], i == 1 ? -2 * by : -by, i == 1 ? 2 * by : by);
    is_[i] += d, moved |= d;
  }
  if (!moved) return;
  const int32_t k1 = is_[0], k2 = is_[1], k3 = is_[2], k4 = is_[3];
  a1 = 2000 + ((k1 * (k1 < 0 ? 2000 : 800)) >> 8);
  a2 = 520 + ((k1 * (k1 < 0 ? 400 : 900)) >> 8);
  f2 = 1750 + ((k1 * (k1 < 0 ? 0 : 350)) >> 8);
  many = k2 < 512 ? 130 + ((k2 * 205) >> 9) : 335 + (((k2 - 512) * 425) >> 9);
  deep = 620 + ((k3 * (k3 < 0 ? 500 : 1700)) >> 8);
  bowl = 200 - ((k4 * (k4 < 0 ? 2000 : 170)) >> 8);
}
static void step() {
  follow(8);
  for (int32_t k = 0; k < 10; k++) ph[k] += (uint32_t)PACE[k];
  gust -= (gust + 179) / 180;
  puff += (gust - puff) >> 4;
  tide = (330 * clockSin(4) + 290 * clockSin(5)) >> 14;
  // the light climbs from sheet to sheet
  int32_t to = 3500 + tide + puff;
  for (int32_t i = 0; i < LAYERS; i++) lit[i] += (to - lit[i]) >> 3, to = lit[i];
}
// every other one of n in a row, s apart, off a curve through its neighbours
static void between(int32_t* p, int32_t s, int32_t n) {
  int32_t* e = p + (n - 1) * s;
  p[s] = (3 * p[0] + 6 * p[2 * s] - p[4 * s]) >> 3;
  for (p += 3 * s; p < e - s; p += 2 * s) *p = (9 * (p[-s] + p[s]) - p[-3 * s] - p[3 * s]) >> 4;
  e[-s] = (3 * e[0] + 6 * e[-2 * s] - e[-4 * s]) >> 3;
}
static void ground() {
  const int32_t p0 = ph[0] >> 16, p1 = ph[1] >> 16, p2 = ph[2] >> 16, p3 = ph[3] >> 16;
  // which way the opening runs, some way either side of level, and how far down the panel the middle of it is
  const int32_t way = -2600 - ((5000 * sin16((int32_t)(ph[6] >> 15)) - 2400 * sin16(p1)) >> 14), ct = sin16(way + 16384), st = sin16(way), mouth = (2300 * sin16((int32_t)(ph[9] >> 15))) >> 14;
  const int32_t at = (4600 * clockSin(7) + 1400 * clockSin(4)) >> 14;
  // u is along the opening, 4096 to half the width of the panel
  for (int32_t k = 0; k < ALONG; k++) {
    const int32_t u = k * 128 - 9216, e = clip(u - mouth, -6000, 6000);
    mid_[k] = at + ((a1 * sin16(((u * 900) >> 8) + p0) + a2 * sin16(((u * f2) >> 8) + p1)) >> 14);
    skew[k] = -90 + ((50 * sin16(((u * 700) >> 8) + p2)) >> 14);
    bed[k] = ((((e * e) >> 11) * bowl) >> 11) + ((480 * sin16(p2 + p3 + 9000 - ((u * 1700) >> 8))) >> 14);
  }
  // the light is under the middle of it, a little to one side: sixteenths of an LED across the panel and down it
  const int32_t c = mid_[(mouth + 9216) >> 7];
  over = 512 + ((((mouth * ct - c * st) >> 14) * 3) >> 6) + ((90 * clockSin(7)) >> 14);
  lamp = 1024 + (((mouth * st + c * ct) >> 14) >> 4) + ((250 * clockSin(6)) >> 14);
  // the ground at every fourth LED, and a curve through those for the ones between
  const int32_t du = 512 * ct, dd = 512 * st;
  for (int32_t j = 0; j < GH; j += 2) {
    const int32_t y = (j - 32) * 256;
    int32_t* p = h + j * GW;
    for (int32_t i = 0, a = y * st - 4096 * ct, b = y * ct + 4096 * st; i < GW; i += 2, a += du, b -= dd) {
      const int32_t u = (a >> 14) + 9216, k = u >> 7, f = u & 127, d = (b >> 14) - mid_[k] - (((mid_[k + 1] - mid_[k]) * f) >> 7);
      const int32_t m = imin(16383, mag(d)), n = m >> 6, lean = 256 + (d < 0 ? -skew[k] : skew[k]);
      int32_t v = (((SIDE[n] + (((SIDE[n + 1] - SIDE[n]) * (m & 63)) >> 6)) * lean) >> 8) + bed[k] + (((bed[k + 1] - bed[k]) * f) >> 7);
      // a slow swell runs through it, so that some sheets are broad and some are hairlines
      if (m > 1500) v += (SIN[((((u * 1337) >> 8) + p3 - ((d * 8084) >> 10)) >> 6) & 1023] * imin(m - 1500, 4096) * (d < 0 ? 5 : 4)) >> 18;
      p[i] = v;
    }
    between(p, 1, GW);
  }
  for (int32_t i = 0; i < GW; i++) between(h + i, GW, GH);
  int32_t low = 1 << 30;
  for (int32_t o = 0; o < N; o++) low = imin(low, h[o]);
  // the lowest place is always as far down as the opening is open, so the light never goes out
  floor_ = imax(300, deep + tide + ((puff * 5) >> 3));
  for (int32_t o = 0; o < N; o++) h[o] = ((h[o] - low - floor_) * many) >> 8;
}

void setup() {
  if (!h) h = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
  if (!h) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), s = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = s;
    SIN[i + 512] = -s;
  }
  for (int32_t i = 0; i < 258; i++) SIDE[i] = (root((uint32_t)(i * i * 4096 + 429025)) - 655) * 19 / 10;
  for (int32_t i = 0; i < 1024; i++) PER[i] = 4194304 / (i * 8 + 70);
  for (int32_t i = 0; i < 256; i++) {
    const int32_t g = imax(0, 4194304 / (i * 256 + 128) - 66);
    FIRM[i] = g * 215 / (g + 197);
    FACE[i] = 140 + g * 65 / (g + 197);
    CORE[i] = pot(DEEP_, 5, i * 4);
    FOLD_[i] = (ease(i < 130 ? i * 2 : 256 - (i - 130) * 256 / 70) * 50) >> 8;
    PART_[i] = (ease(((mag(128 - i) * 5) >> 1) + 4) * 360) >> 8;
  }
  int32_t a = 1 << 24, b = 1 << 24;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t up = ease(i * 9 + 8);
    SHADE_[i] = 15 + ((ease(i * 256 / 160) * 241) >> 8);
    EDGE_[i] = (up * (b >> 16)) >> 8;
    FALL_[i] = (((up * (5 + (((a >> 16) * 243) >> 8))) >> 8) * (256 - ((EDGE_[i] * 215) >> 8))) >> 8;
    a -= a / 110, b -= b / 34;
  }
  acc = gust = puff = tide = 0;
  for (int32_t i = 0; i < LAYERS; i++) lit[i] = 0;
  readKnobs();
  is_[0] = 0, is_[1] = -1, is_[2] = 0, is_[3] = 0;
  follow(2048);
  for (int32_t k = 0; k < 10; k++) ph[k] = esp_random();
  for (int32_t k = 0; k < 200; k++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sheetsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &openK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!h) return;
  readKnobs();
  if (input.btnPressed[0]) gust = 4096;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
  ground();
}

// two colours, each at its own strength; red and blue share a word, sixteen bits each, and neither reaches the other
static inline __attribute__((always_inline)) void put(int32_t x, int32_t y, uint32_t p, uint32_t m, uint32_t l, uint32_t w) {
  const uint32_t rb = ((p & 0xff00ff) * l + (m & 0xff00ff) * w) >> 8;
  PFCanvas::setPixel(x, y, (rb >> 16) & 255, (((p >> 8) & 255) * l + ((m >> 8) & 255) * w) >> 8, rb & 255);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (h) {
    // this frame's colour of each sheet, by how high it lies, and of its edge, which takes some of the colour below, the first one gold from the opening itself; a glow passes outwards over them, and the colours come and go a little
    const int32_t pass = ph[8] >> 16, turn = 80 + ((80 * clockSin(9)) >> 14);
    // and the light itself cools to red and comes back
    const int32_t heat = 185 + ((71 * clockSin(5)) >> 14);
    int32_t last = 0;
    uint32_t under = DEEP_[3];
    for (int32_t n = 0; n < LAYERS; n++) {
      const int32_t l = clip(((lit[n] >> 4) * ((n ? 480 : 256) + ((95 * sin16(pass - n * 13000)) >> 14))) >> 8, 0, 256);
      const uint32_t c = pot(PAPER_, 6, n * 76800 / many + (n ? turn : turn >> 1));
      body[n] = blend(0, c, l);
      rim[n] = blend(0, blend(c, n == 1 ? 0xff8048 : under, n == 1 ? 170 : 150), l);
      // at its edge the opening has the colour and the light of the first sheet, and it comes to its own further down
      if (!n) for (int32_t i = 0; i < 256; i++) {
        const int32_t k = ease(i * 3);
        hue_[i] = blend(c, CORE[(i * heat) >> 8], k), lid_[i] = (((70 + ((i * 130) >> 8)) * k) >> 8) - ((FOLD_[i] * (i >> 1)) >> 7), lip_[i] = (((FALL_[60] * l) >> 8) * (256 - k)) >> 8, gilt_[i] = (EDGE_[60] * (256 - k)) >> 8;
      }
      if (bright(body[n]) || bright(rim[n])) last = n;
      under = c;
    }
    const int32_t depth = 16711680 / imax(1, (floor_ * many) >> 8);  // so that the lowest place is 255
    const int32_t end = (last + 1) << 12;
    for (int32_t i = 0; i < GW - 1; i++) wide_[i] = 120 + ((ease(256 - ((mag(i * 32 + 16 - over) * 90) >> 8)) * 136) >> 8);
    for (int32_t j = 0; j < GH - 1; j++) {
      const int32_t glow = 150 + ((ease(256 - ((mag(j * 32 + 16 - lamp) * 41) >> 8)) * 106) >> 8);
      const int32_t *h0 = h + j * GW, *h1 = h0 + GW;
      for (int32_t i = 0; i < GW - 1; i++) {
        const int32_t a = h0[i], b = h0[i + 1], c = h1[i], d = h1[i + 1];
        if (a >= end && b >= end && c >= end && d >= end) continue;
        // four LEDs share how steep it is and how much light there is
        const int32_t gx = mag(b + d - a - c), gy = mag(c + d - a - b), slope = PER[imin(1023, (gx > gy ? gx + ((gy * 3) >> 3) : gy + ((gx * 3) >> 3)) >> 3)];
        const int32_t per = imin(slope, WIDE), near_ = (glow * wide_[i]) >> 8, flat = (a < 4096 ? per : slope) >> 8, firm = (FIRM[flat] * near_) >> 8, along = i * 4 + j + (pass >> 8), core = (near_ * near_) >> 8, face = (FACE[flat] * near_) >> 8;
        const int32_t ab = 3 * a + b, ba = a + 3 * b, cd = 3 * c + d, dc = c + 3 * d, x = 2 * i, y = 2 * j;
        const int32_t v0 = (3 * ab + cd) >> 4, v1 = (3 * ba + dc) >> 4, v2 = (ab + 3 * cd) >> 4, v3 = (ba + 3 * dc) >> 4;
        // an LED of a sheet, bright by the sheet's own edge and dark under the next
        const auto sheet = [&](int32_t x, int32_t y, int32_t v, uint32_t p, uint32_t m, int32_t start, uint32_t face, uint32_t firm) __attribute__((always_inline)) {
          const int32_t from = imin(255, (((v & 4095) * per) >> 16) + start), to = clip((start ? (per >> 5) + 60 : per >> 4) - from, 0, 255);
          put(x, y, p, m, (((FALL_[from] * SHADE_[to]) >> 8) * face) >> 8, (EDGE_[from] * firm) >> 8);
        };
        const int32_t n = a >> 12;
        if (n >= 0 && n == b >> 12 && n == c >> 12 && n == d >> 12) {
          // all four are of one sheet
          const int32_t part = n ? PART_[(along + n * 150) & 255] : 256, start = n ? 0 : 60;
          if (part < 8) continue;
          const uint32_t p = body[n], m = rim[n], fa = (face * part) >> 8, fi = (firm * part) >> 8;
          sheet(x, y, v0, p, m, start, fa, fi), sheet(x + 1, y, v1, p, m, start, fa, fi), sheet(x, y + 1, v2, p, m, start, fa, fi), sheet(x + 1, y + 1, v3, p, m, start, fa, fi);
          continue;
        }
        const auto led = [&](int32_t x, int32_t y, int32_t v) __attribute__((always_inline)) {
          if (v < 0) {
            // the opening, dark under its edge
            const int32_t down = (imin(255, (-v * depth) >> 16) * core) >> 8;
            put(x, y, hue_[down], rim[0], imin(256, (lip_[down] * face + (lid_[down] + ((SHADE_[imin(255, (-v * per) >> 16)] * 90) >> 8)) * near_) >> 8), (gilt_[down] * firm) >> 8);
            return;
          }
          const int32_t n = imin(LAYERS, v >> 12), part = n ? PART_[(along + n * 150) & 255] : 256;
          if (part >= 8) sheet(x, y, v, body[n], rim[n], n ? 0 : 60, (face * part) >> 8, (firm * part) >> 8);
        };
        led(x, y, v0), led(x + 1, y, v1), led(x, y + 1, v2), led(x + 1, y + 1, v3);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Ajar
