// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Through Line
// Author:  patternflow-lab
// Lineage: The band under Inigo Quilez's domain warping, a row of stripes read through a field that has been pushed about, here through the angle round a point off the panel, with a distance field in front of it for the thread. Pattern round 728
// Twin:    incoming/pattern-study/patterns/through-line.js (the JavaScript is the source of truth)
//
// The device's copy of Through Line, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Thirty times a second two fields are worked out at 561 corners, one
// every four LEDs. The angle round the point the bands come from takes a divide,
// a square root and two sines. The distance to the thread takes a square root,
// four sines and three divides, two of them for how steeply that distance
// changes, so that the thread stays as thick where it winds. A frame reads both
// fields between the corners with two adds for each LED, then looks up the
// band, the shadow of the thread and the colour.
// That is two multiplies and three look-ups for an LED inside a band, and five
// multiplies more for the few on the thread. The row of bands is laid out again
// while the third knob turns, 8192 places with two multiplies each, and the
// ramps while the last one does. No divide for an LED, nothing is a float but
// the knobs, and nothing is allocated after setup(). PFMem gives 21 KB for the
// row of bands and the two fields, and the sines and the ramps are 18 KB of
// statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ThroughLine {
const char* NAME = "Through Line";
const char* const KNOB_LABELS[4] = {"Bend", "Bands", "Width", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 33333;  // a tick is in microseconds, 30 a second
constexpr int32_t CELL = 4, GX = W_ / CELL + 1, GY = H_ / CELL + 1;  // what is slow to work out is worked out every four LEDs
constexpr int32_t MANY = 16, FINE = 512, LONG = MANY * FINE;  // how many bands there are before the same ones come again, and how many places there are from one to the next
constexpr int32_t REACH = 256;  // how far the thread's shadow reaches, 16ths of an LED
constexpr uint32_t BANDS[5][5] = {  // what a band looks like from its edge to its brightest line, for five hues
  {0x000000, 0x11215c, 0x2061a1, 0x44b1c2, 0xb1ece2}, // blue
  {0x000000, 0x22105a, 0x5336a7, 0x8772d0, 0xcdbeea}, // violet
  {0x000000, 0x371351, 0x8e3387, 0xc75791, 0xe6a9bd}, // plum
  {0x000000, 0x411226, 0x9b2e4c, 0xcf5e6d, 0xe6b19d}, // rose
  {0x000000, 0x480f11, 0xac3526, 0xd06b3d, 0xeac383}, // fire
};
constexpr uint32_t THREAD[5][5] = {  // and the thread that goes with each
  {0x000000, 0x561a10, 0xb8642e, 0xe5b46f, 0xf6e8bb}, // amber
  {0x000000, 0x562b14, 0xc18637, 0xeccf71, 0xf9f2c3}, // gold
  {0x000000, 0x4f3616, 0xc0993b, 0xf0dd7f, 0xfbf6d4}, // lemon
  {0x000000, 0x15463c, 0x399c88, 0x91e0c7, 0xe8fbf2}, // mint
  {0x000000, 0x13274f, 0x3070ab, 0x67bbdd, 0xdbf4f8}, // ice
};
constexpr int32_t FLOW[8] = {2273792, 1552128, 1259264, 1040896, 1426432, 6819072, 4623360, 1662976};  // how fast each goes, 4294967296ths of a turn in a tick: the point the bands come from round the panel, its sway, the thread's sway, the row of bands along itself, the thread from side to side, the light across, the light up and down, the bends

float bendK = 0.0f, bandsK = 2.0f, widthK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t LINE[REACH], OVER[REACH];  // across the thread, from its middle out: how bright it is, 1023 at most, and how much of a band behind it is left, 256ths
static uint8_t BELL[129];  // a soft light, from its middle out
static uint32_t one[1024], two[1024];
static uint8_t lightX[W_], lightY[H_], hotX[W_], hotY[H_];
static int32_t *band = nullptr, *line = nullptr;
static uint16_t* row = nullptr;
static uint32_t way[8];
static int32_t k_[4], want[4], acc = 0, push = 0, swing = 0, hue = -1000, broad = -1000;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sine(int32_t a) { return SIN[a & 4095]; }
static int32_t wave(uint32_t w) {  // the sine of so many 4294967296ths of a turn, between the places of the table
  const uint32_t i = w >> 20;
  const int32_t a = SIN[i];
  return a + (((SIN[(i + 1) & 4095] - a) * (int32_t)((w >> 12) & 255)) >> 8);
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}

// The row of bands laid out straight: how bright it is at each place, 1023 at most. Every band has a width of its own, and its brightest line lies a little to one side.
static void lay(int32_t wide) {
  memset(row, 0, LONG * sizeof(uint16_t));
  for (int32_t i = 0; i < MANY; i++) {
    const uint32_t h = hash(11u + (uint32_t)i);
    const int32_t half = ((100 + ((60 * (int32_t)(h & 255u)) >> 8)) * wide) >> 8, mid = i * FINE + ((((int32_t)((h >> 8) & 255u) - 128) * 102) >> 8);
    const int32_t top = (half * 287) >> 10, near = 16777216 / (half - top), far = 16777216 / (half + top);
    for (int32_t j = -half; j <= half; j++) {
      const int32_t d = j + top, q = imin(4096, (abs(d) * (d < 0 ? near : far)) >> 12), m = 4096 - ((q * q) >> 12), l = imin(1023, (m * (3277 + ((m * 819) >> 12))) >> 14), at = (mid + j) & (LONG - 1);
      if (l > row[at]) row[at] = (uint16_t)l;
    }
  }
}
// The colours of 1024 levels of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    uint32_t c = 0;
    for (int32_t b = 16; b >= 0; b -= 8) c = (c << 8) | (uint32_t)mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
    C[i] = c;
  }
}

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  push -= (push + 15) >> 4, swing += (push - swing) >> 2;  // a tap
  for (int32_t i = 0; i < 8; i++) way[i] += (uint32_t)((FLOW[i] >> 8) * (256 + swing));
}

// Where everything is, at each corner of the grid. Places are in 16ths of an LED.
static void place() {
  const int32_t bend = k_[0] < 0 ? mix(-96, -256, -k_[0]) : mix(-96, 256, k_[0]), many = k_[1], turn = (int32_t)(way[7] >> 20);
  const int32_t wide = ((k_[2] < 0 ? mix(256, 116, -k_[2]) : mix(256, 400, k_[2])) * (many < 512 ? mix(128, 256, many - 256) : 256)) >> 8;  // of the room each band has, and with fewer of them there is more room, not more band
  if (broad != wide) broad = wide, lay(wide);
  const int32_t out = bend < 0 ? mix(330, 1000, -bend) : mix(330, 300, bend);  // how far off the point is that the bands come from, 256ths: further for straighter ones
  const int32_t hook = bend < 0 ? ((53 + ((bend * 53) >> 8)) * 330) / out : 53 + ((bend * 40) >> 8), loose = 256 + (bend < 0 ? bend : (bend * 190) >> 8), wind = 256 + (imax(0, bend) * 130 >> 8);  // how far they turn on the way, how much they wander, and how often
  const int32_t per = (((3277 * (many < 512 ? mix(132, 270, many - 256) : mix(270, 640, many - 512))) >> 8) * imax(170, ((out * 268) >> 8) - ((bend * (bend < 0 ? 260 : 140)) >> 8))) >> 8;  // bands to a radian, 4096ths, so that about as many are seen when they are straight as when they are hooked
  const uint32_t a = way[0] + (uint32_t)(wave(way[1]) * 58368), b = a + 1789569707u + (uint32_t)(wave(way[2]) * 87381);
  const int32_t px = 512 + ((((wave(a + 1073741824u) * 800) >> 12) * out) >> 8), py = 1024 + ((((wave(a) * 1472) >> 12) * out) >> 8);
  int32_t cx = 512 - px, cy = 1024 - py, d = root(cx * cx + cy * cy);
  const int32_t ux = (cx * 4096) / d, uy = (cy * 4096) / d, at = (int32_t)(way[3] >> 16) + ((((d * 256) / out) * 7) >> 1), wa = turn, wb = turn * 2 + 700, warp = (1600 * loose) >> 8, mid = d;  // angles are read from the line through the middle of the panel, so that the cut in them points away from it
  const int32_t far = bend < 0 ? 65536 / (256 + ((bend * 192) >> 8)) : 256, qx = 512 + ((((wave(b + 1073741824u) * 1200) >> 12) * far) >> 8), qy = 1024 + ((((wave(b) * 1760) >> 12) * far) >> 8);  // the thread is an arc round a point of its own
  cx = 512 - qx, cy = 1024 - qy, d = root(cx * cx + cy * cy);
  const int32_t off = (wave(way[4]) * ((abs(cx) * 200 + abs(cy) * 460) / d)) >> 12, rad = (d + off) * 4, sway = imin(loose, 264) * 3, slope = (sway * wind >> 8) * 201 >> 9, wc = turn + 1900, wd = turn * 2 + 3100;
  for (int32_t j = 0, n = 0; j < GY; j++) for (int32_t i = 0; i < GX; i++, n++) {
    int32_t x = i * 64 - px, y = j * 64 - py;
    const int32_t f = (x * ux + y * uy) >> 12, g = (y * ux - x * uy) >> 12, m = abs(f), o = abs(g), z = (imin(m, o) * 4096) / imax(imax(m, o), 1);
    int32_t e = (z * (3217 + (((4096 - z) * (1002 + ((z * 272) >> 12))) >> 12))) >> 12;  // the angle, 4096ths of a radian
    if (o > m) e = 6434 - e;
    if (f < 0) e = 12868 - e;
    if (g < 0) e = -e;
    e += (((root(x * x + y * y) - mid) * hook) >> 4) + (((sine((((i - 8) * 78 + (j - 16) * 47) * wind >> 8) + wa) + sine((((j - 16) * 88 - (i - 8) * 44) * wind >> 8) + wb)) * warp) >> 13);
    band[n] = (((e * per) >> 12) + at) & 65535;  // 4096 from one band to the next
    // How far it is from the thread, 64ths of an LED: from the arc, pushed about, and over how steeply that changes here, or the thread would swell where it winds.
    x = (i * 64 - qx) * 2, y = (j * 64 - qy) * 2;
    const int32_t r = root(x * x + y * y), s1 = (((i - 8) * 96 + (j - 16) * 108) * wind >> 8) + wc, s2 = (((j - 16) * 124 - (i - 8) * 70) * wind >> 8) + wd, c1 = (sine(s1 + 1024) * slope) >> 10, c2 = (sine(s2 + 1024) * slope) >> 10;
    const int32_t sx = abs((x * 4096) / r + ((c1 * 96 - c2 * 70) >> 7)), sy = abs((y * 4096) / r + ((c1 * 108 + c2 * 124) >> 7)), steep = imax(1400, (imax(sx, sy) * 983 + imin(sx, sy) * 407) >> 10);
    line[n] = ((r * 2 - rad + (((sine(s1) + sine(s2)) * sway) >> 13)) * 4096) / steep;
  }
  const int32_t lx = 512 + ((wave(way[5]) * 320) >> 12), ly = 1024 + ((wave(way[6]) * 640) >> 12), dx = lx - qx, dy = ly - qy, dl = root(dx * dx + dy * dy);  // where the light is, and the place on the thread nearest to it, which is where the thread is hot
  const int32_t hx = qx + (dx * (d + off)) / dl, hy = qy + (dy * (d + off)) / dl;
  for (int32_t x = 0; x < W_; x++) lightX[x] = BELL[imin(128, (abs(x * 16 - lx) * 96) >> 10)], hotX[x] = BELL[imin(128, (abs(x * 16 - hx) * 100) >> 10)];
  for (int32_t y = 0; y < H_; y++) lightY[y] = BELL[imin(128, (abs(y * 16 - ly) * 66) >> 10)], hotY[y] = BELL[imin(128, (abs(y * 16 - hy) * 74) >> 10)];
}

void setup() {
  if (!band) band = (int32_t*)PFMem::alloc(2 * GX * GY * sizeof(int32_t) + LONG * sizeof(uint16_t));
  if (!band) return;
  line = band + GX * GY, row = (uint16_t*)(line + GX * GY);
  for (int32_t i = 0; i < 2048; i++) {  // Q12, Bhaskara's rational sine
    const int32_t v = i * (2048 - i), q = (int32_t)(((int64_t)v * 65536) / (20971520 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 2048] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 128; i++) {
    const uint32_t q = (uint32_t)(16384 - i * i), h = (q * q) >> 14;
    BELL[i] = (uint8_t)imin(255, (int32_t)((h * h) >> 20));
  }
  for (int32_t i = 0; i < REACH; i++) {
    const int32_t u = imin(256, (i * 256) / 46), m = 256 - ((u * u) >> 8), v = REACH - i;
    LINE[i] = (uint16_t)imin(1023, (m * m) >> 6), OVER[i] = (uint16_t)(((256 - ((v * v) >> 10)) * (256 - ((m * (m + 256)) >> 9))) >> 8);
  }
  first = true, acc = 0, push = 0, swing = 0, hue = -1000, broad = -1000;
}

void update(float dt, const InputFrame& input) {
  if (!band) return;
  static float* const knob[4] = {&bendK, &bandsK, &widthK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), i == 1 ? 768 : 256);
  }
  bool moved = first;
  if (first) {
    const uint32_t seed = esp_random();
    first = false;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (uint32_t i = 0; i < 8; i++) way[i] = hash(seed + i);
    way[0] = (way[0] >> 5) + 2885681152u, way[4] &= 0x80000000u;  // it opens with the bands coming in from the upper left, and the thread through the middle
  }
  if (input.btnPressed[0]) push = 6000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step(), moved = true;
  if (moved) place();
}

void draw() {
  if (!band) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t t = imin(1023, k_[3] * 4), c = t >> 8;
    ramp(one, BANDS[c], BANDS[c + 1], t & 255), ramp(two, THREAD[c], THREAD[c + 1], t & 255);
  }
  for (int32_t y = 0; y < H_; y++) {
    const int32_t f = y & 3, ly = lightY[y], hy = hotY[y];
    for (int32_t i = 0, n = (y >> 2) * GX, x = 0; i < GX - 1; i++, n++) {
      // Both fields from the four corners of the cell. The bands' runs round at sixteen of them, so the way from one corner to the next is the short one.
      const int32_t p = band[n], d = (int16_t)(band[n + GX] - p), q = line[n + GX] - line[n];
      int32_t a = p * 16 + d * f * 4, b = line[n] * 16 + q * f * 4;
      const int32_t da = (int16_t)(band[n + 1] - p) * (4 - f) + ((int16_t)(band[n + GX + 1] - p) - d) * f, db = (line[n + 1] - line[n]) * (4 - f) + (line[n + GX + 1] - line[n + GX]) * f;
      for (int32_t e = 0; e < CELL; e++, x++, a += da, b += db) {
        const int32_t m = row[(a >> 7) & (LONG - 1)];
        int32_t r = abs(b) >> 6;
        uint32_t c = 0;
        if (m) {
          const int32_t l = (m * (44 + ((lightX[x] * ly * 150) >> 16))) >> 8;
          c = one[r < REACH ? (l * OVER[r]) >> 8 : l];
        }
        if (r < 64) {  // on the thread, which is thicker where it is hot
          const int32_t hot = (hotX[x] * hy) >> 8;
          r = (r * (400 - ((hot * 200) >> 8))) >> 8;
          const uint32_t t = two[(LINE[r] * (80 + ((hot * 175) >> 8))) >> 8], u = c + t, up = (u ^ c ^ t) & 0x1010100u;  // a colour that has run over stays full
          c = up ? (u - up) | (up - (up >> 8)) : u;
        }
        if (c & 0xf0f0f0u) PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);  // under 16 the panel shows nothing
      }
    }
  }
  PFCanvas::present();
}
}  // namespace ThroughLine
