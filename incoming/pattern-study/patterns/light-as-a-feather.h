// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light as a Feather
// Author:  patternflow-lab
// Lineage: original, pattern round 722; tapered strokes set along a bending line, each drawn from its root
// Twin:    incoming/pattern-study/patterns/light-as-a-feather.js (the JavaScript is the source of truth)
//
// The device's copy of Light as a Feather, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No LED asks which barb it is on. Each column goes up the quill once,
// two LEDs at a time, and asks where the barb that starts there crosses it: two
// multiplies and one look-up for how far a barb has risen that far out. Only
// the LEDs between two answers are filled, and of those only the ones on a
// barb go on, for three look-ups and five multiplies. Two thirds of the panel
// is never touched. The quill, the reach of each side and the light of each
// barb are worked out once a frame. Nothing here is a float but the knobs, and
// nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LightAsAFeather {
const char* NAME = "Light as a Feather";
const char* const KNOB_LABELS[4] = {"Bend", "Barbs", "Spread", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, LAST = 150, RINGS = 3, NB = 137, MOST = 40;  // microseconds, 60 ticks a second; ticks a gust lasts and how many at once; places along the quill, one an LED, from 4 above the panel to 4 below; barbs to a side at the most
constexpr uint32_t GO[5] = {1253000u, 1025000u, 1823000u, 2392000u, 6265000u}, FROM[5] = {3490000000u, 0u, 0u, 0u, 3000000000u};  // slow clocks, 4294967296ths of a turn in a tick, and where each starts: the turn on the quill, how deep it bows, where the bow sits, its sway, and the light that climbs
constexpr uint32_t PAIR[7][2][5] = {  // what a level of light looks like going up, one side and then the other, for seven places of the last knob
  {{0x000000, 0x123c3f, 0x288679, 0x49c0a5, 0x9ee8cd}, {0x000000, 0x14144f, 0x2d3c9f, 0x5174c9, 0x8ebae1}},
  {{0x000000, 0x162953, 0x267797, 0x4cc2bd, 0xa4eadc}, {0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1}},
  {{0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1}, {0x000000, 0x3a0f34, 0x852c63, 0xbe567b, 0xe097a6}},
  {{0x000000, 0x3a0f34, 0x852c63, 0xbe567b, 0xe097a6}, {0x000000, 0x45141f, 0xa9552d, 0xe0a65c, 0xf1d9a2}},
  {{0x000000, 0x430b18, 0x9a2337, 0xcd5c4d, 0xe0a174}, {0x000000, 0x45141f, 0xa9552d, 0xe0a65c, 0xf1d9a2}},
  {{0x000000, 0x2f0f1e, 0x823b4e, 0xd0887c, 0xf2d7bc}, {0x000000, 0x3d2011, 0xa6742f, 0xe8c168, 0xf8efc2}},
  {{0x000000, 0x20253b, 0x5e6886, 0xbac4d7, 0xffffff}, {0x000000, 0x3d2011, 0xa6742f, 0xe8c168, 0xf8efc2}},
};
constexpr int32_t PITCH[5] = {3328, 2304, 1536, 1024, 768};  // from one barb to the next, 128ths of an LED, for five places of the second knob
constexpr int32_t LONG[16] = {265, 212, 241, 224, 258, 205, 247, 232, 270, 218, 236, 251, 209, 262, 227, 244};  // how long each of sixteen barbs in turn is, 256ths

float bendK = 0.0f, barbsK = 2.0f, spreadK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static uint32_t *one = nullptr, *two = nullptr;
static uint16_t* level = nullptr;
static int32_t PART[1024], X[NB], inv[2][NB], cut[NB], len[2][MOST], lit[2][MOST];
static int16_t SIN[1025], ROOM[NB], CLIMB[161], THIN[130], TONE[130], BODY[257], gust_[NB];
static int32_t k_[4], want[4], ring[RINGS], next_ = 0, acc = 0, hue = -1000, up = 0;
static uint32_t ph[5];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t ease(int32_t u) { return (u * u * (768 - 2 * u)) >> 16; }  // 0 to 256, slow at both ends
static inline int32_t over(int32_t v, int32_t a, int32_t b) { return ease(v <= a ? 0 : imin(256, ((v - a) * 256) / (b - a))); }  // how far v is from a to b, eased
static inline int32_t three(int32_t a, int32_t b, int32_t c, int32_t k) { return k < 0 ? mix(b, a, -k) : mix(b, c, k); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t at(int32_t i) { return (int32_t)(ph[i] >> 16); }

// The colours of 1024 levels of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    uint32_t c = 0;
    int32_t top = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | (uint32_t)v, top = imax(top, v);
    }
    C[i] = top > 12 ? c : 0;  // under what the panel shows
  }
}

void setup() {
  if (!one) one = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (one && !two) two = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (two && !level) level = (uint16_t*)PFMem::alloc(W_ * H_ * sizeof(uint16_t));
  if (!level) return;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < NB; i++) {  // how long the barbs may be, 1024ths: short at the foot, long a third of the way up, short at the tip. s runs from 0 at the foot to 1024 at the tip
    const int32_t s = ((132 - i) * 555) >> 6, a = over(s, 40, 440), t = s >= 1055 ? 0 : imin(1024, ((1055 - s) * 1024) / 563);
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= t * 1024) r++;  // the root, so the tip is blunt
    ROOM[i] = (int16_t)((a * mix(t, r, 190)) >> 8);
  }
  for (int32_t i = 0; i < 161; i++) {  // a barb leaves the quill level and rises: 1024ths of its climb, by how far out it is in 128ths of a side
    int32_t r = 0;
    while ((r + 1) * (r + 1) * 128 <= i * i * i * 64) r++;
    CLIMB[i] = (int16_t)r;
  }
  for (int32_t i = 0; i < 130; i++) {  // along a barb, from its root to its tip in 128ths: 65536 over half its thickness, and how bright it is
    const int32_t u = i * 8, th = ((512 - ((u * 61) >> 10)) * (256 - over(u, 737, 1044))) >> 8;  // 1024ths of the way to the next barb
    THIN[i] = (int16_t)(262144 / imax(24, th)), TONE[i] = (int16_t)((over(u, -30, 60) * (270 - ((over(u, 0, 1024) * 155) >> 8))) >> 8);
  }
  for (int32_t i = 0; i < 257; i++) BODY[i] = (int16_t)ease(imin(256, ((256 - i) * 256) / 243));  // across a barb, from its middle
  PART[0] = 0;
  for (int32_t i = 1; i < 1024; i++) PART[i] = 65536 / i;
  for (int32_t i = 0; i < RINGS; i++) ring[i] = 999;
  first = true, acc = 0, hue = -1000, up = 0, next_ = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 5; i++) ph[i] += GO[i];
  for (int32_t i = 0; i < RINGS; i++)
    if (ring[i] < 999) ring[i]++;
  up = (up + 45) & 1048575;  // the barbs move up one place every 24 seconds, 65536ths of a place
}

void update(float dt, const InputFrame& input) {
  if (!level) return;
  static float* const knob[4] = {&bendK, &barbsK, &spreadK, &hueK};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = i == 1 ? 0.0f : -1.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 5; i++) ph[i] = FROM[i] + (esp_random() >> 5);  // near the pose it opens best in, never quite the same
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) ring[next_] = 0, next_ = (next_ + 1) % RINGS;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// One side of the feather in one column of LEDs. v is 0 for the left and 1 for the right.
static void column(int32_t x, int32_t v, int32_t climb, int32_t per, int32_t from, int32_t start) {
  const int32_t *L = lit[v], *N = len[v], *I = inv[v];
  int32_t y0 = 0, a0 = 0;
  bool was = false;
  for (int32_t i = 0; i < NB; i += 2) {  // down the quill, asking where the barb that starts there crosses this column
    const int32_t d = v ? x * 128 - X[i] : X[i] - x * 128;
    if (d < 0) { was = false; continue; }
    const int32_t a = (d * I[i]) >> 16;  // how far out, 1024ths of a side
    if (a > cut[i]) { was = false; continue; }
    const int32_t q = a >> 3, y1 = (i - 4) * 128 - (((CLIMB[q] + (((CLIMB[q + 1] - CLIMB[q]) * (a & 7)) >> 3)) * climb) >> 10);
    if (was) {
      const int32_t lo = imin(y0, y1), hi = imax(y0, y1), part = PART[imin(1023, hi - lo)];
      for (int32_t y = imax(0, (lo + 127) >> 7); y < H_ && y * 128 < hi; y++) {
        const int32_t t = ((y * 128 - y0) * part) >> 9, f = y1 < y0 ? -t : t;  // 128ths of the way from the last answer to this one
        const int32_t g = ((((i - 6) * 128 + f * 2) * per) >> 10) + from, j = (g >> 16) - start, n = N[j];
        if (!n) continue;
        const int32_t u = ((a0 + (((a - a0) * f) >> 7)) * n) >> 18;  // how far along its barb, 128ths
        if (u > 129) continue;
        const int32_t m = (iabs((g & 65535) - 32768) * THIN[u]) >> 16;
        if (m > 255) continue;
        const int32_t l = (((BODY[m] * TONE[u]) >> 8) * L[j]) >> 6, p = y * W_ + x;
        if (l > (level[p] >> 1)) level[p] = (uint16_t)(l * 2 + v);
      }
    }
    was = true, y0 = y1, a0 = a;
  }
}

void draw() {
  if (!level) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t u = imin(1535, (k_[3] + 256) * 3), c = u >> 8;
    ramp(one, PAIR[c][0], PAIR[c + 1][0], u & 255), ramp(two, PAIR[c][1], PAIR[c + 1][1], u & 255);
  }
  const int32_t five = imin(3, k_[1] >> 8), pitch = mix(PITCH[five], PITCH[five + 1], k_[1] - five * 256), turn = at(0), deep = 896 + ((sin14(at(1)) * 384) >> 14), sits = 5215 + ((sin14(at(2)) * 5215) >> 14), sway = at(3);
  const int32_t climb = three(8300, 5888, 1500, k_[2]), wide = three(3700, 5120, 5400, k_[2]);  // how far a barb rises and how far it reaches, 128ths of an LED
  const int32_t near_ = (pitch >> 8) + 1;  // half a place, in LEDs
  int32_t least = 99999, most = 0;
  for (int32_t i = 0; i < NB; i++) {
    int32_t g = 0;  // how hard the gust blows at a place along the quill, 256ths
    for (int32_t r = 0; r < RINGS; r++)
      if (ring[r] < LAST) { const int32_t d = iabs(i - 164 + ((ring[r] * 13) >> 3)); if (d < 48) g = imax(g, ease(256 - ((d * 683) >> 7))); }
    gust_[i] = (int16_t)g;
    const int32_t n = (132 - i) * 555, bow = ((n >> 8) * (n >> 8)) >> 8;  // n is 65536ths of the way from the foot to the tip, and the bend grows with the square of that
    X[i] = 2688 + ((n * 5) >> 7) + ((deep * sin14(((n * 159) >> 8) + sits)) >> 14) + ((((sin14(sway + ((n * 90) >> 8)) * 512) >> 14) * (n >> 8)) >> 8) + ((k_[0] * (bow * 13 - 900)) >> 8) + g * 3;
    least = imin(least, X[i]), most = imax(most, X[i]);
    cut[i] = imin(1130, ((imax(ROOM[i], imax(ROOM[imax(0, i - near_)], ROOM[imin(NB - 1, i + near_)])) * 276) >> 8) + 8);  // no barb near here is longer
    for (int32_t v = 0; v < 2; v++) inv[v][i] = 1073741824 / ((wide * (169 + ((sin14(turn + ((n * 65) >> 8) + v * 26076) * 87) >> 14))) >> 4);  // 1024 out at the end of a side
  }
  const int32_t per = 67108864 / pitch, from = up, start = ((from - (per >> 1)) >> 16) - 1;  // the barbs are counted in 65536ths of a place, and v moves one side half a place on
  for (int32_t j = 0; j < MOST; j++)
    for (int32_t v = 0; v < 2; v++) {  // each barb on each side: how long it is and how much light it takes
      const int32_t mid = (int32_t)(((int64_t)((start + j) * 65536 + 32768 - from + v * 32768) * pitch) >> 16), i = clip((mid >> 7) + 4, 0, NB - 1), n = (132 - i) * 555;  // where its root is
      const int32_t face = 128 + (sin14(turn + ((n * 65) >> 8) + v * 26076) >> 7), wave = 128 + (sin14(((n * 204) >> 8) - at(4) + v * 14600) >> 7);
      const int32_t id = (start + j) & 15, l = (ROOM[i] * LONG[(id * 5 + v * 7) & 15]) >> 8;
      len[v][j] = mid < -512 || mid > 16960 || l < 40 ? 0 : 33554432 / l;  // 1 over it
      lit[v][j] = imax(66 + ((face * (120 + ((wave * 136) >> 8)) * 190) >> 16), gust_[i]);
    }
  memset(level, 0, W_ * H_ * sizeof(uint16_t));
  for (int32_t x = 0; x < W_; x++) {
    if (x * 128 <= most) column(x, 0, climb, per, from, start);
    if (x * 128 >= least) column(x, 1, climb, per, from - 32768, start);
  }
  for (int32_t y = 80; y < H_; y++) {  // the bare quill at the foot
    const int32_t q = X[y + 4], l = (y - 80) * 14;
    for (int32_t x = imax(0, (q >> 7) - 1); x < imin(W_, (q >> 7) + 3); x++) {
      const int32_t c = (imax(0, 168 - iabs(x * 128 - q)) * l) >> 7;
      if (c > (level[y * W_ + x] >> 1)) level[y * W_ + x] = (uint16_t)(c * 2 + 1);
    }
  }
  const uint16_t* p = level;
  for (int32_t y = 0; y < H_; y++)
    for (int32_t x = 0; x < W_; x++) {
      const int32_t v = *p++;
      if (!v) continue;
      const uint32_t o = (v & 1 ? two : one)[imin(1023, v >> 1)];
      if (o) PFCanvas::setPixel(x, y, (uint8_t)(o >> 16), (uint8_t)(o >> 8), (uint8_t)o);
    }
  PFCanvas::present();
}
}  // namespace LightAsAFeather
