// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Focal Plane
// Author:  patternflow-lab
// Lineage: original, pattern round 768, sheet 770; the magnification of a thin lens held in front of a picture, one less its distance over its focal length, and Gabriel Lippmann's plate of small lenses (1908)
// Twin:    incoming/pattern-study/patterns/focal-plane.js (the JavaScript is the source of truth)
//
// The device's copy of Focal Plane, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every LED finds the lens it is under and where in it, looks from there
// at one place on the light, and takes the mean of as much of the light as it
// covers. That mean is two looks into a table of sums and the one division in
// the loop. How far off a lens is gets asked only where one lens ends and the
// next begins. Nothing in the loop depends on what the picture shows, so every
// setting costs about the same.
//
// Only the knobs are floats, and libm is never called. Nothing is kept but
// tables, 8 KB with the colours.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FocalPlane {
const char* NAME = "Focal Plane";
const char* const KNOB_LABELS[4] = {"Lift", "Edge", "Curl", "Shape"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, STEP = 16667;  // sixty steps a second. An LED is 256
constexpr int32_t FAR_[5] = {492, 4915, 9830, 17694, 25558};  // K1's five stops, how far off the middle of the sheet is, 4096 for one focal length
constexpr int32_t RIM[5] = {-4096, -900, 2458, 700, 0}, BASE_[5] = {4096, 4096, 4096, 3000, 2600}, FOLD[5] = {0, 0, 0, 176, 256};  // K2's, how much stronger a lens is at its rim than in its middle, how strong it is there, and how far it is folded
constexpr int32_t ROUND_[5] = {900, 335, 700, 1200, 1900}, SADDLE[5] = {-900, 335, 700, 1200, 1900}, LINE_[5] = {256, 256, 256, 150, 0};  // K3's, how the light is bent across and down, and how much of it is straight
constexpr int32_t WIDE[5] = {25856, 17152, 11264, 6144, 3328}, TALL[5] = {4608, 8704, 15360, 26624, 46080};  // K4's
constexpr int32_t ACROSS = 200, ALONG = 360, BOW = 102;  // the lens is stronger along than across, 256 for as strong as K1 says, and its rows are a little bowed
constexpr int32_t SWELL = 3072, NEXT_ = 11474, ABOVE = 17732, BRICK = 26214;  // how high the swell goes, 4096 for the whole of FAR, how far on it is one lens over and one lens down, 65536 to a turn, and how far each file is set down from the last, 65536 for a whole lens
constexpr int32_t PITCH = 546, DRIFT = 3579139, SLIDE = 102;  // one over 120 LEDs, from one light to the next, and how fast the light goes and the sheet
constexpr int32_t LEAN = 3650, SWAY = 1500, OFF_ = 8192, TURN = 1600;  // how far round the sheet is, how far it sways, and how far round from that the light is and sways
constexpr int32_t DARK = 160, SHADE = 160, WARM = 2458, COLD = 8192;  // how much of 256 a picture loses that is too fine, and a lens in focus on its lower side, how far off a lens begins to be cold, and how much farther it is all cold
constexpr int32_t DOWN_ = 20, HELD = 50, UP_ = 130;  // a tap, in steps
constexpr int32_t NEAR_[18] = {0, 0, 0, 24, 8, 4, 110, 40, 14, 220, 110, 50, 255, 200, 150, 255, 248, 238}, DEEP[18] = {0, 0, 0, 0, 8, 34, 0, 50, 120, 30, 130, 220, 150, 215, 255, 245, 252, 255};  // the light, from none to all, in a lens that touches and in one far off
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 768, 256};

float liftK = 0.0f, edgeK = 2.0f, curlK = 0.0f, shapeK = 0.06f;  // where the Lab opens them

static int32_t sine[257], sum[1026], k_[4];
static uint8_t ink[512][6];
static int32_t us_ = 0, swell_ = 0, way_ = 0, lean_ = 0, age = 0;
static uint32_t ph = 0, slid = 0;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one
static inline int32_t pick(const int32_t* stops, int32_t at, int32_t bits) { const int32_t i = least(3, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); }
static inline int32_t many(int32_t v) { return 67108864 / v; }  // lenses to an LED, 262144 for one
static inline int32_t upTo(int32_t v, int32_t all) { const int32_t u = v & 65535, i = u >> 6; return (v >> 16) * all + sum[i] * 64 + (sum[i + 1] - sum[i]) * (u & 63); }  // all the light from 0 to there

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 257; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  sum[0] = 0;
  for (int32_t i = 0; i < 1025; i++) {  // one light, a short rise and a long fall, added up so that any stretch of it is one subtraction
    const int32_t z = 1024 - i;
    sum[i + 1] = sum[i] + (i < 62 ? i * 1023 / 62 : z * (z + 480) * 341 / 462401);
  }
  for (int32_t i = 0; i < 512; i++) {  // from no light to all of it
    const int32_t v = i * 5, j = (v >> 9) * 3, g = v & 511;
    for (int32_t z = 0; z < 3; z++) ink[i][z] = (uint8_t)((NEAR_[j + z] * (512 - g) + NEAR_[j + 3 + z] * g) >> 9), ink[i][z + 3] = (uint8_t)((DEEP[j + z] * (512 - g) + DEEP[j + 3 + z] * g) >> 9);
  }
  us_ = 0, slid = 0, age = 0, first = true, ask = false;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  swell_ = (int32_t)(esp_random() >> 16);
  way_ = (int32_t)(esp_random() >> 16);
  lean_ = (int32_t)(esp_random() >> 16);
  ph = (esp_random() >> 16) << 16;
}

static void step(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 8; k_[i] += e ? e : d > 0 ? 1 : d < 0 ? -1 : 0; }
  swell_ = (swell_ + 61) & 65535, way_ = (way_ + 23) & 65535, lean_ = (lean_ + 17) & 65535, ph += (uint32_t)DRIFT;
  slid += (uint32_t)((SLIDE * many(pick(WIDE, k_[3] + 256, 7))) >> 14);
  if (age) age = age < 200 ? age + 1 : 0;
  if (ask && !age) ask = false, age = 1;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&liftK, &edgeK, &curlK, &shapeK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = i == 1 ? 0.0f : -1.0f, high = i == 1 ? 4.0f : i == 2 ? 3.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  first = false;
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k2 = k_[1], k3 = k_[2] + 256, k4 = k_[3] + 256;
  const int32_t far = pick(FAR_, k_[0] + 256, 7), rim = pick(RIM, k2, 8), base = pick(BASE_, k2, 8), fold = pick(FOLD, k2, 8);
  const int32_t cx = pick(ROUND_, k3, 8), cy = pick(SADDLE, k3, 8), line = pick(LINE_, k3, 8) * PITCH, wide = pick(WIDE, k4, 7), tall = pick(TALL, k4, 7), iw = many(wide), ih = many(tall);
  const int32_t lean = LEAN + ((wave(lean_) * SWAY) >> 14), way = lean + OFF_ + ((wave(way_) * TURN) >> 14), cr = wave(lean + 16384), sr = wave(lean);
  const int32_t ax = (line * (wave(way + 16384) >> 2)) >> 12, ay = (line * (wave(way) >> 2)) >> 12, gx = ax >> 8, gy = ay >> 8;
  const int32_t all = sum[1024] * 64, fine = (40263680 / most(far, 6000)) >> 5;
  const uint32_t sl = slid, at = ph;
  int32_t li = 0, lj = 0, d = -1, cold = 0, focus = 0;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t py = y * 256 - 16256;
    for (int32_t x = 0, px = -8064, down = py * cr + 8064 * sr, over = py * sr - 8064 * cr; x < W_; x++, px += 256, down -= 256 * sr, over += 256 * cr) {
      // which lens this LED is under, and where in it, 32768 from its middle to its rim
      const int32_t qy = down >> 14, qx = (over >> 14) + (((qy >> 4) * (qy >> 4) * BOW) >> 16);
      const int32_t u = (int32_t)((uint32_t)((qx * iw) >> 10) + sl), i = u >> 16, v = (int32_t)((uint32_t)((qy * ih) >> 10) + (uint32_t)i * (uint32_t)BRICK), j = v >> 16;
      if (d < 0 || i != li || j != lj) {  // another lens, and how far off it is
        li = i, lj = j;
        d = far + ((((wave((int32_t)((uint32_t)i * (uint32_t)NEXT_ + (uint32_t)j * (uint32_t)ABOVE + (uint32_t)swell_)) * SWELL) >> 14) * far) >> 12);
        if (age) {
          const int32_t a = (((int32_t)(((uint32_t)i << 16) + 32768u - sl) >> 8) * (wide >> 8)) >> 8, b = (((int32_t)(((uint32_t)j << 16) + 32768u - (uint32_t)i * (uint32_t)BRICK) >> 8) * (tall >> 8)) >> 8, t = age - (most(size(a), size(b)) >> 1);
          const int32_t e = t < 0 || t >= UP_ ? 0 : t < DOWN_ ? t * 256 / DOWN_ : t < HELD ? 256 : (UP_ - t) * 256 / (UP_ - HELD);
          d = (d * (256 - ((e * e * (768 - 2 * e)) >> 16))) >> 8;
        }
        cold = clip((d - WARM) >> 5, 0, COLD >> 5), focus = (most(0, 4096 - size(d - 4096)) * SHADE) >> 12;
      }
      const int32_t X = (u & 65535) - 32768, Y = (v & 65535) - 32768, X2 = (X * X) >> 15, Y2 = (Y * Y) >> 15, r = X2 + Y2;
      const int32_t m = (d * (base + ((rim * (rim < 0 ? r - ((X2 * Y2) >> 15) : r - ((((r >> 2) * (r >> 2)) >> 11) * 205 >> 10))) >> 15))) >> 12;
      const int32_t mx = (m * ACROSS) >> 8, my = (m * ALONG) >> 8, bx = X + (((2 * size(X) - 32768 - X) * fold) >> 8), by = Y + (((2 * size(Y) - 32768 - Y) * fold) >> 8);
      // where on the light it looks, and how much of the light it takes in
      const int32_t fx = (((bx * wide) >> 18) * (mx >> 2)) >> 12, fy = (((by * tall) >> 18) * (my >> 2)) >> 12;
      const int32_t ux = px - ((fx * cr - fy * sr) >> 10), uy = py - ((fx * sr + fy * cr) >> 10), vx = ux >> 4, vy = uy >> 4;
      const int32_t p = (int32_t)(((uint32_t)ux * (uint32_t)ax + (uint32_t)uy * (uint32_t)ay + (uint32_t)vx * (uint32_t)vx * (uint32_t)cx + (uint32_t)vy * (uint32_t)vy * (uint32_t)cy + at) >> 16);
      const int32_t g = least(65535, size(gx + ((cx * vx) >> 11)) + size(gy + ((cy * vy) >> 11)));
      const int32_t h = clip((((g * ((most(size(4096 - mx), size(4096 - my)) + 2 * size(m - ((d * base) >> 12)) + ((m * fold) >> 8) + 1200) >> 6)) >> 6) * 26) >> 6, 40, 32767);
      const int32_t dim = ((256 - least(DARK, (h * fine) >> 12)) * (256 - ((focus * ((Y + 32768) >> 8)) >> 8))) >> 8;
      const uint8_t* const c = ink[least(511, ((upTo(p + h, all) - upTo(p - h, all)) / (2 * h) * dim) >> 9)];
      const int32_t warm = 256 - cold;
      PFCanvas::setPixel(x, y, (uint8_t)((c[0] * warm + c[3] * cold) >> 8), (uint8_t)((c[1] * warm + c[4] * cold) >> 8), (uint8_t)((c[2] * warm + c[5] * cold) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace FocalPlane
