// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Open Shade
// Author:  patternflow-lab
// Lineage: original, pattern round 715; soft shades taken one after another out of the light of a single lamp, each leaf two arcs and a curl, each bough a chain that droops and rides the wind after it has blown past the one above
// Twin:    incoming/pattern-study/patterns/open-shade.js (the JavaScript is the source of truth)
//
// The device's copy of Open Shade, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, four slow angles, the wind and
// a spring for each of 7 boughs and 70 leaves, four multiplies a spring. A
// frame first finds how far the lamp reaches on each row and leaves the rest
// dark. Then the shades, 23 leaves as it opens and 40 at most, each with its
// length of twig: nine sines and a dozen divisions a leaf, two multiplies to
// find where a row of it begins and ends, and for each LED in between seven
// multiplies and two look-ups. The ones with a soft edge, as it opens all but
// the bough nearest the wall, are worked out on every second LED of every
// second row, a quarter of the work, and filled in between. Last, each LED the
// lamp reaches takes its light: five multiplies, a look-up for the lamp and one
// or two for the colour. Nothing here is a float but the knobs, and nothing is
// allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OpenShade {
const char* NAME = "Open Shade";
const char* const KNOB_LABELS[4] = {"Leaf", "Boughs", "Slant", "Away"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t TICK = 16667;     // microseconds, 60 ticks a second
constexpr int32_t NB = 7, NL = 10;  // boughs, and the most leaves on one
constexpr int32_t FW = 33, FH = 65, FINE = 560;  // the shades with a softer edge than this are worked out on every second LED of every second row, and filled in between
// each bough: where it comes in and which way, how far it droops by its end, how many leaves and how many LEDs apart, how large they are and how far off the wall
constexpr int32_t BOUGH[NB][8] = {
    {74, -6, 140, -46, 10, 8, 345, 0},  {-14, 16, 24, 44, 6, 14, 450, 2}, {-12, 78, 10, 40, 4, 13, 350, 1}, {80, 108, 190, -34, 3, 15, 380, 1},
    {78, 48, 164, -30, 6, 13, 420, 2}, {-14, 48, 6, 40, 4, 13, 380, 1},  {16, -14, 80, 14, 7, 11, 310, 2},
};
constexpr int32_t FROM[NB] = {-128, 0, 160, 320, 512, 640, 768};  // the second knob at which each starts to reach in
constexpr int32_t EDGE[3][3] = {{200, 330, 560}, {380, 570, 940}, {620, 860, 1300}}, DARK[3] = {232, 220, 206};  // how soft the edge of a shade is, close to the wall, where it opens and away from it, and how dark it is, by how far off the bough is
constexpr uint32_t GO[4] = {900000, 1370000, 617000, 431000};  // the slow angles: the lamp across and down, and the boughs, how they lie and how far in they reach
constexpr uint32_t INK[6] = {0x000000, 0x0a1c20, 0x164c4a, 0x58a088, 0xc4e8bc, 0xf8fff0}, SHADE[4] = {0x000000, 0x160c26, 0x2c1844, 0x442460};

float leafK = 0.0f, boughsK = 2.0f, slantK = 0.0f, awayK = 0.06f;  // where the Lab opens them

static uint32_t *COL = nullptr, *DIM = nullptr;  // the light and the shade, by how much of it there is
static uint16_t *T = nullptr, *F = nullptr;      // how much of the light gets past the leaves, of 4096, those with a fine edge and the soft ones
static int16_t SIN[1025], FORM[257], SOFT[257], from_[2][H_], to_[2][H_];  // and where on each row the lamp's light begins and ends, by both
static uint16_t POOL[1024];
static int32_t sway[NB], sv[NB], turn_[NB * NL], tv[NB * NL], set_[NB * NL], size_[NB * NL], spring[NB * NL], roll[NB * NL], curl_[NB * NL];
static int32_t edge;  // how far off, squared, the lamp gives too little for an LED to come on
static int32_t past[256], k_[4], want[4], wind, blow, puff, wait_, gust, now_, beat, acc;
static uint32_t ph[4], seed = 1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }  // t in 256ths
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos14(int32_t a) { return sin14(a + 16384); }
static inline int32_t deg(int32_t d) { return (d * 65536) / 360; }
static int32_t rnd(uint32_t n) {
  seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5;
  return (int32_t)((seed >> 8) % n);
}
static uint32_t ramp(const uint32_t* s, int32_t m, int32_t i) {
  const int32_t n = imin(m - 1, (i * m) >> 10), f = i * m - n * 1024;
  uint32_t c = 0;
  for (int32_t b = 16; b >= 0; b -= 8) {
    const int32_t p = (s[n] >> b) & 255, q = (s[n + 1] >> b) & 255;
    c = (c << 8) + (uint32_t)(p + (((q - p) * f) >> 10));
  }
  return c;
}

void setup() {
  if (!T) T = (uint16_t*)PFMem::alloc(W_ * H_ * sizeof(uint16_t)), F = (uint16_t*)PFMem::alloc(FW * FH * sizeof(uint16_t)), COL = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t)), DIM = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t f = (i * (256 - i) * (360 - i)) / 15847;
    FORM[i] = (int16_t)((f * (336 - ((f * 80) >> 8))) >> 8);  // half the width of a leaf along its length, Q8, from the stalk to the tip
    SOFT[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  }
  for (int32_t i = 0, g = 16777216; i < 1024; i++) {
    POOL[i] = (uint16_t)imin(65535, (imax(0, (g >> 8) - 4910) * 277) >> 8), g -= g / 395 + 1;  // the light by how far the lamp is, squared, down to none
    COL[i] = ramp(INK, 5, i), DIM[i] = ramp(SHADE, 3, i);
  }
  // lit and shaded both come to 24 or less wherever the light is under 1600
  edge = 1023;
  while (edge > 0 && POOL[edge - 1] < 1600) edge--;
  edge *= 8192;
  for (int32_t i = 0; i < 256; i++) past[i] = 0;
  for (int32_t b = 0; b < NB; b++) sway[b] = sv[b] = 0;
  for (int32_t i = 0; i < NB * NL; i++) turn_[i] = tv[i] = 0;
  first = true, wind = blow = puff = wait_ = gust = now_ = beat = acc = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 4; i++) ph[i] += GO[i];
  if (--wait_ <= 0) wait_ = 36 + rnd(110), blow = rnd(421) - 210;  // the wind makes up its mind again
  puff += (blow * 64 - puff) >> 5, wind += (puff - wind) >> 5;     // in no hurry
  gust -= (gust >> 5) + (gust > 0 ? 1 : 0);
  now_ = (now_ + 1) & 255, beat = (beat + 1) & 65535;
  past[now_] = (wind >> 6) + gust;
  for (int32_t b = 0; b < NB; b++) {
    // each hears the wind as much later as it hangs lower
    const int32_t y0 = BOUGH[b][1] >> 1, w = past[(now_ - 10 - clip(y0, 0, 80)) & 255];
    sv[b] += (((w * 90 - sway[b]) * 52) >> 16) - ((sv[b] * 18) >> 10);
    sway[b] += sv[b];
    for (int32_t j = 0; j < NL; j++) {
      const int32_t i = b * NL + j, wl = past[(now_ - 10 - clip(y0 + j * 5, 0, 150)) & 255];
      tv[i] += (((wl * 330 - turn_[i]) * spring[i]) >> 16) - ((tv[i] * 26) >> 10);
      turn_[i] += tv[i];
    }
  }
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&leafK, &boughsK, &slantK, &awayK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false, seed = esp_random();
    if (!seed) seed = 1;
    for (int32_t i = 0; i < 4; i++) ph[i] = (uint32_t)rnd(65536) << 16;
    ph[0] = ph[1] = 0;  // the lamp opens in its middle place
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t b = 0; b < NB; b++)
      for (int32_t j = 0; j < NL; j++) {
        const int32_t i = b * NL + j, off = 4600 + rnd(5200);
        set_[i] = (j & 1 ? off : -off) + rnd(1800) - 900;  // how far off the bough a leaf points
        size_[i] = 176 + rnd(130), spring[i] = 150 + rnd(330), roll[i] = rnd(65536), curl_[i] = rnd(161) - 80;
      }
    for (int32_t i = 0; i < 400; i++) step();
  }
  if (input.btnPressed[0]) gust = 520;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// A strip across the panel, m to either side of the line through a middle that runs on by k LEDs a row: how far each row's part of it
// reaches, so that an LED that would only come out as it went in is never looked at. All 256ths of an LED.
struct Strip {
  int32_t k, half;
  bool any;
};
static Strip strip(int32_t c, int32_t n, int32_t m) {
  if (iabs(n) < 512) return {0, 0, false};
  return {(c * 256) / n, (m * 128) / (iabs(n) >> 7) + 256, true};
}
static inline void within(const Strip& s, int32_t z, int32_t over, int32_t dy, int32_t& x0, int32_t& x1) {
  if (!s.any) return;
  const int32_t mid = over + ((dy * s.k) >> 8);
  x0 = imax(x0, (mid - s.half) >> z), x1 = imin(x1, ((mid + s.half) >> z) + 1);
}

// a length of twig, a soft line
static void twig(int32_t g, int32_t X, int32_t Y, int32_t a, int32_t length, int32_t soft, int32_t dark, int32_t lean) {
  const int32_t c = cos14(a), n = sin14(a), w = soft + 130, half = length >> 1, mx = X + ((c * half) >> 14), my = Y + ((n * half) >> 14);
  const int32_t rx = ((iabs(c) * half) >> 14) + w, ry = ((iabs(n) * half) >> 14) + w, slope = 8388608 / w, z = 8 + g, up = (1 << z) - 1, W = g ? FW : W_, du = c * (1 << z), dv = n * (1 << z);
  const int32_t y0 = imax(0, (my - ry + (256 << g) - 1) >> (8 + g)), y1 = imin((g ? FH : H_) - 1, (my + ry) >> (8 + g));
  const Strip across = strip(c, n, w), along = strip(-n, c, half);
  dark = dark * 300 / (170 + soft);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << z) - my, over = mx - lean * ((y << g) - 64);
    int32_t x0 = imax(from_[g][y], (over - rx + up) >> z), x1 = imin(to_[g][y], (over + rx) >> z);
    within(across, z, over, dy, x0, x1), within(along, z, over, dy, x0, x1);
    const int32_t dx = x0 * (1 << z) - over;
    int32_t U = dx * c + dy * n, V = dy * c - dx * n;
    uint16_t* t = (g ? F : T) + y * W + x0;
    for (int32_t x = x0; x <= x1; x++, t++, U += du, V -= dv) {
      const int32_t u = U >> 14;
      if (u < -half || u >= half) continue;
      const int32_t d = imax(0, w - iabs(V >> 14));
      *t = (uint16_t)((*t * (uint32_t)(65536 - SOFT[imin(256, (d * slope) >> 15)] * dark)) >> 16);
    }
  }
}

// the shade of one leaf: its middle, the way it points, half its length and half its width, 256ths of an LED
static void leaf(int32_t g, int32_t mx, int32_t my, int32_t c, int32_t n, int32_t length, int32_t wide, int32_t curl, int32_t soft, int32_t dark, int32_t lean) {
  const int32_t rx = ((iabs(c) * length + iabs(n) * wide) >> 14) + soft, ry = ((iabs(n) * length + iabs(c) * wide) >> 14) + soft;
  const int32_t y0 = imax(0, (my - ry + (256 << g) - 1) >> (8 + g)), y1 = imin((g ? FH : H_) - 1, (my + ry) >> (8 + g));
  if (y0 > y1) return;
  const int32_t inv = 8388608 / length, slope = 8388608 / soft, side = curl >> 1, z = 8 + g, up = (1 << z) - 1, W = g ? FW : W_, du = c * (1 << z), dv = n * (1 << z);
  // past its end the shade goes on by as much as its edge is soft, and the curl with it
  const int32_t on = 256 + soft * 256 / length, high = soft + wide + ((iabs(curl) * ((on * on) >> 8)) >> 8) - iabs(side);
  const Strip across = strip(c, n, high), along = strip(-n, c, length + soft);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << z) - my, over = mx - lean * ((y << g) - 64);
    int32_t x0 = imax(from_[g][y], (over - rx + up) >> z), x1 = imin(to_[g][y], (over + rx) >> z);
    within(across, z, over, dy, x0, x1), within(along, z, over, dy, x0, x1);
    const int32_t dx = x0 * (1 << z) - over;
    int32_t U = dx * c + dy * n, V = dy * c - dx * n;
    uint16_t* t = (g ? F : T) + y * W + x0;
    for (int32_t x = x0; x <= x1; x++, t++, U += du, V -= dv) {
      const int32_t u = ((U >> 14) * inv) >> 16, v = iabs((V >> 14) + ((curl * u * u) >> 14) - side), in = clip(u, -128, 128);
      // from the edge of its shade inwards; past either end that is how far off the end is too
      const int32_t d = imax(0, soft - v + ((-iabs(u - in) * length) >> 7) + ((wide * FORM[in + 128]) >> 8));
      *t = (uint16_t)((*t * (uint32_t)(65536 - SOFT[imin(256, (d * slope) >> 16)] * dark)) >> 16);
    }
  }
}

void draw() {
  const int32_t lean = k_[2] < 0 ? mix(80, -140, -k_[2]) : mix(80, 200, k_[2]);  // how far it all leans, 256ths of an LED a row
  const int32_t stir = 420 + imin(1500, iabs(wind) >> 4);
  const int32_t slim = imax(0, -k_[0]), broad = imax(0, k_[0]), away = imax(0, k_[3]), close_ = imax(0, -k_[3]);
  const int32_t grow = mix(mix(256, 200, close_), 400, away), apart = (256 + grow) >> 1;  // the nearer the lamp, the larger the shade, and the further out from the middle
  const int32_t sx = (sin14((int32_t)(ph[0] >> 16)) * 7) >> 6, sy = (sin14((int32_t)(ph[1] >> 16)) * 6) >> 6;  // the lamp, 256ths of an LED from its middle place
  const int32_t lx = 31 * 256 + sx, ly = 62 * 256 + sy * 2;
  for (int32_t y = 0, e = 0; y < H_; y++) {
    // the light is as wide as it was a row ago, or a little more or less
    const int32_t fy = (y * 256 - ly) >> 4, left = edge - fy * fy * 4, skew = lx - lean * (y - 64);
    while (e * e * 16 < left) e += 8;
    while (e > 0 && (e - 8) * (e - 8) * 16 >= left) e -= 8;
    const int32_t x0 = left > 0 ? imax(0, (skew - e * 16) >> 8) : W_, x1 = left > 0 ? imin(W_ - 1, ((skew + e * 16) >> 8) + 1) : W_ - 1;
    from_[0][y] = (int16_t)x0, to_[0][y] = (int16_t)x1;
    uint16_t* const t = T + y * W_;
    for (int32_t x = x0; x <= x1; x++) t[x] = 4096;
  }
  for (int32_t j = 0; j < FH; j++) {  // a soft one is asked for by the rows on both sides of it
    const int32_t a = imin(H_ - 1, imax(0, j * 2 - 1)), b = imin(H_ - 1, j * 2), c = imin(H_ - 1, j * 2 + 1);
    from_[1][j] = (int16_t)(imin(from_[0][a], imin(from_[0][b], from_[0][c])) >> 1), to_[1][j] = (int16_t)((imax(to_[0][a], imax(to_[0][b], to_[0][c])) + 1) >> 1);
  }
  for (int32_t i = 0; i < FW * FH; i++) F[i] = 4096;
  const int32_t longer = mix(mix(256, 390, slim), 190, broad) * 7, wider = mix(mix(92, 52, slim), 196, broad);
  for (int32_t b = 0; b < NB; b++) {
    const int32_t* const B = BOUGH[b];
    const int32_t many = B[4], gap = B[5] * mix(grow, (grow * 330) >> 8, slim), size = (B[6] * grow) >> 8, off = B[7], reach = clip((k_[1] - FROM[b]) * 2, 0, 256);
    if (reach <= 0) continue;
    int32_t a = deg(B[2]) + (sway[b] >> 4) + ((sin14((int32_t)(ph[2] >> 16) + b * 23000) * 2000) >> 14);
    if (slim) a -= (sin14(a * 2) * slim * 40) >> 16;  // with narrow leaves the boughs lie flatter and lower, and the leaves further apart
    const int32_t out = (256 - reach) * 48 + ((sin14((int32_t)(ph[3] >> 16) + b * 15000) * 1700) >> 14);
    int32_t X = 8192 + (B[0] - 32) * apart - ((cos14(a) * out) >> 14) - ((sx * (off + 1)) >> 2), Y = 15872 + (B[1] - 62) * apart + slim * 26 - ((sin14(a) * out) >> 14) - ((sy * (off + 1)) >> 2);
    const int32_t soft = mix(mix(EDGE[1][off], EDGE[0][off], close_), EDGE[2][off], away), dark = DARK[off], g = soft < FINE ? 0 : 1, bend = deg(B[3]) / many + (sway[b] >> 6);
    for (int32_t j = 0; j < many; j++) {
      const int32_t i = b * NL + j, X0 = X, Y0 = Y;
      X += (cos14(a) * gap) >> 14, Y += (sin14(a) * gap) >> 14;
      twig(g, X0, Y0, a, gap, soft, dark >> 1, lean);
      a += bend;
      int32_t q = a + mix(set_[i], set_[i] >> 1, slim);
      if (slim) q += (sin14(16384 - q) * slim * 235) >> 16;  // and the leaves hang
      q += (turn_[i] >> 4) + ((sin14(roll[i] + beat * (300 + ((i * 37) & 127))) * stir) >> 14);
      const int32_t length = (((size * size_[i]) >> 8) * longer) >> 8;  // half as long as it is, 256ths of an LED
      const int32_t face = 150 + ((iabs(sin14(roll[i] + (turn_[i] >> 3))) * 106) >> 14);
      const int32_t wide = (((length * wider) >> 8) * face) >> 8, c = cos14(q), n = sin14(q);
      leaf(g, X + ((c * length) >> 14), Y + ((n * length) >> 14), c, n, length, wide, (curl_[i] * length) >> 8, soft, dark, lean);
    }
  }

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t fy = (y * 256 - ly) >> 4, fy2 = fy * fy * 4, skew = lx - lean * (y - 64);
    const uint16_t *t = T + y * W_ + from_[0][y], *f0 = F + (y >> 1) * FW, *f1 = f0 + (y & 1) * FW;
    uint16_t row[FW];
    for (int32_t i = 0; i < FW; i++) row[i] = (uint16_t)((f0[i] + f1[i]) >> 1);
    for (int32_t x = from_[0][y]; x <= to_[0][y]; x++, t++) {
      const int32_t fx = (x * 256 - skew) >> 4, far = (fx * fx * 16 + fy2) >> 13;
      const int32_t open = (*t * ((row[x >> 1] + row[(x + 1) >> 1]) >> 1)) >> 12;
      const int32_t pool = POOL[imin(1023, far)], lit = (pool * (150 + ((open * 640) >> 12))) >> 16, dim = (pool * (4096 - open)) >> 18;
      if (lit <= 24 && dim <= 24) continue;
      const uint32_t p = COL[imin(1023, lit)];
      uint32_t r = p >> 16, e = (p >> 8) & 255, b = p & 255;
      if (dim > 24) {  // with less shade than that the light is the brighter in every channel
        const uint32_t q = DIM[imin(1023, dim >> 1)], u = q >> 16, v = (q >> 8) & 255, w = q & 255;
        r = u > r ? u : r, e = v > e ? v : e, b = w > b ? w : b;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)e, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace OpenShade
