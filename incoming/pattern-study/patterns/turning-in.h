// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Turning In
// Author:  patternflow-lab
// Lineage: original, pattern round 718; a stack of ellipses turned one after another, each worked out column by column from its half width, its lean and its depth, lit by the direction its rim faces, with the plate above hiding what is behind it
// Twin:    incoming/pattern-study/patterns/turning-in.js (the JavaScript is the source of truth)
//
// The device's copy of Turning In, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame works out 23 plates once each: six sines, a square root and
// five divides. The panel is then drawn a column at a time. A column asks each
// plate how far down its rim is there and which way it faces: a dozen
// multiplies, one look-up for the depth, one for the length of the normal and
// one for each lamp. That is under a thousand rims in a frame, and a rim is
// three or four LEDs tall. The column is added up in two short rows of
// integers, and only its LEDs over the panel's floor are written. Nothing here
// is a float but the knobs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace TurningIn {
const char* NAME = "Turning In";
const char* const KNOB_LABELS[4] = {"Blade", "Wring", "Eye", "Lamps"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;         // microseconds, 60 ticks a second
constexpr int32_t PLATES = 23, PITCH = 1540, THICK = 800, AIR = 330;  // how many plates, from one to the next, through one and the least air between two, 256ths of an LED
constexpr uint32_t CREAM[5] = {0x000000, 0x130e0e, 0x483836, 0xb09890, 0xf0e0d6};   // what a level of the one light looks like
constexpr uint32_t WINE[5] = {0x000000, 0x160a0d, 0x401d26, 0x703b45, 0x98646c};  // and of the other
constexpr uint32_t GO[6] = {1530000, 1130000, 470000, 1870000, 2350000, 690000};  // the slow angles, 4294967296ths of a turn in a tick

float bladeK = 0.0f, wringK = 2.0f, eyeK = 0.0f, lampsK = 0.06f;  // where the Lab opens them

static uint32_t *PALE = nullptr, *DEEP = nullptr;
static int16_t SIN[1025], DEEPS[1025], UNIT[1025], LIFT[1025];
static int32_t k_[4], want[4], more[PLATES], to = 0, acc, pale_[H_ + 1], deep_[H_ + 1];
static uint32_t ph[6];
static bool first = true;

struct Plate {
  int32_t x, y, w, per, lean, deep, nl, nd, nw, fall;  // its middle across and down, half its width and one over that, how its rim leans and how deep it is, the same three over its length, and how lit it is by height
};
static Plate plates[PLATES];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos14(int32_t a) { return sin14(a + 16384); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static uint32_t* ramp(const uint32_t* S) {
  uint32_t* C = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  for (int32_t i = 0; C && i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    C[i] = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255;
      C[i] = (C[i] << 8) | (uint32_t)(p + (((q - p) * f) >> 8));
    }
  }
  return C;
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 14; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}

void setup() {
  if (!DEEP) {
    PALE = ramp(CREAM);
    if (PALE) DEEP = ramp(WINE);
    if (!DEEP) return;
  }
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 1024; i++) {
    DEEPS[i] = (int16_t)root((1048576 - i * i) * 16);              // how far to the front the rim is by how far out it is, Q12
    UNIT[i] = (int16_t)(524288 / root(imax(20, i) * 16));          // one over a length by its square in 1024ths, Q12
    LIFT[i] = (int16_t)imin(1023, (i * root(i * 1024) + i * i) >> 11);  // how bright a rim looks by how squarely the light meets it
  }
  for (int32_t i = 0; i < PLATES; i++) more[i] = 0;
  first = true, acc = 0, to = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 6; i++) ph[i] += GO[i];
  for (int32_t i = PLATES - 1; i > 0; i--) more[i] += (more[i - 1] - more[i]) >> 2;  // a plate follows the one under it
  more[0] += (to - more[0]) >> 4;
}

void update(float dt, const InputFrame& input) {
  if (!DEEP) return;
  static float* const knob[4] = {&bladeK, &wringK, &eyeK, &lampsK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 6; i++) ph[i] = hash(seed + i);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) {
    if (to >= 1 << 24) {
      to -= 1 << 24;
      for (int32_t i = 0; i < PLATES; i++) more[i] -= 1 << 24;
    }
    to += 32768;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (!DEEP) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 16), p4 = (int32_t)(ph[4] >> 16), p5 = (int32_t)(ph[5] >> 16);
  const int32_t round = imax(0, -k_[0]), thin = imax(0, k_[0]), hard = k_[1] - 512, lead = 84 + ((sin14(p5) * 100) >> 14), side = k_[3] + (((256 - iabs(k_[3])) * lead) >> 8), tilt = 62 + ((k_[2] * (k_[2] > 0 ? 84 : 116)) >> 8);  // the two halves of K1, how hard it is wrung, which lamp leads just now and how far the eye looks down, 256ths
  const int32_t flat = 158 + ((round * 98) >> 8) - ((thin * 66) >> 8), full = 5050 - ((round * 1700) >> 8) + ((thin * 500) >> 8), swell = 1500 - ((round * 500) >> 8), wind = 700 + ((round * 1900) >> 8);  // how deep a plate is for its width, half its width in 256ths of an LED, how far that goes up and down the stack, and how far the stack winds
  const int32_t turn = hard < 0 ? 1232 + ((hard * 1000) >> 8) : 1232 + ((hard * 900) >> 8), loose = (sin14(p2) * 850) >> 14;  // how far a plate is turned from the one under it, and how far that comes and goes
  const int32_t sway = (sin14(p5 + 9000) * 2600) >> 14, la = 2400 + sway + ((side * (side > 0 ? 8600 : 1200)) >> 8), lb = 30800 + sway + ((side * (side > 0 ? 1200 : 8600)) >> 8);  // where the two lamps stand: one comes round to the front and the other stays at its side
  const int32_t near1 = 4000 - imax(0, -side) * 5, glow = 256 - ((imax(0, side) * 90) >> 8), near2 = 4096 - imax(0, side) * 2;  // a lamp that stays at its side is turned down, and so is the light that comes back from the room
  const int32_t lx = (cos14(la) * near1) >> 14, lz = (sin14(la) * near1) >> 14, rx = (cos14(lb) * near2) >> 14, rz = (sin14(lb) * near2) >> 14;
  const int32_t drop = (tilt * 2900) >> 8, pitch = PITCH + ((imax(0, k_[2]) * 420) >> 8);
  for (int32_t i = 0; i < PLATES; i++) {  // from the foot up
    Plate& o = plates[i];
    const int32_t u = i - 11, v = u * 2200;
    const int32_t A = full + (((sin14(v + p0) * 3 + sin14(((v * 3) >> 1) - p1) * 2) * (swell >> 2)) >> 14), B = (A * flat) >> 8;  // half the width of an oval and half its depth
    const int32_t th = p4 + u * (turn + loose) + ((sin14(v - p3) * 5200) >> 14) + more[i], c = cos14(th), n = sin14(th), lean = v - p3 + more[i];  // which way it is turned, and where it hangs on the winding line
    const int32_t ac = (A * c) >> 14, as = (A * n) >> 14, bc = (B * c) >> 14, bs = (B * n) >> 14, w = root(ac * ac + bs * bs);  // half its width as it is seen
    const int32_t kz = ((ac * as - bs * bc) / w), h = ((A * B) / w), one = (16777216 / A);  // how its front leans to one side and how far it comes forward
    o.x = 8192 + ((cos14(lean) * wind) >> 14);  // where its middle is, across
    o.y = 16384 - u * pitch - drop - (THICK >> 1) + ((sin14(u * 2900 + p1) * 900) >> 14) + ((((sin14(lean) * wind) >> 14) * tilt) >> 8);  // and down, a little closer here and wider there
    o.w = w, o.per = (4194304 / w), o.lean = kz, o.deep = h;
    o.nl = (kz * one) >> 12, o.nd = (h * one) >> 12, o.nw = (w * one) >> 12;
    o.fall = clip(300 - ((u * u * u * u * 5) >> 8), 40, 256);  // the ends go into the dark
  }
  const bool up = tilt >= 0;
  for (int32_t x = 0; x < W_; x++) {
    int32_t lo = H_, hi = -1, hid = up ? -1000000 : 1000000;
    for (int32_t j = 0; j < PLATES; j++) {  // from above the upper plate hides the one under it, and from below the lower one
      const Plate& o = plates[up ? PLATES - 1 - j : j];
      const int32_t dx = x * 256 + 128 - o.x, inner = o.w + 128 - iabs(dx);
      if (inner <= 0) continue;
      const int32_t q = clip((dx * o.per) >> 10, -4096, 4096), e = DEEPS[iabs(q) >> 2];
      const int32_t y0 = o.y + ((((o.lean * q + o.deep * e) >> 12) * tilt) >> 8), y1 = y0 + THICK, r = 256 - ((imin(768, inner) * 85) >> 8), taper = (r * r * (THICK >> 1)) >> 16;  // a rim is thinner toward its ends
      const int32_t a = up ? imax(y0 + taper, hid) : y0 + taper, b = up ? y1 - taper : imin(y1 - taper, hid);
      hid = up ? imax(hid, y1 + AIR) : imin(hid, y0 - AIR);
      if (b <= a) continue;
      const int32_t nx = (o.nd * q - o.nl * e) >> 12, nz = (o.nw * e) >> 12, one = UNIT[imin(1024, (nx * nx + nz * nz) >> 14)];
      const int32_t m = (LIFT[clip((((nx * lx + nz * lz) >> 12) * one) >> 14, 0, 1024)] * o.fall) >> 8;
      const int32_t n = ((LIFT[clip((((nx * rx + nz * rz) >> 12) * one) >> 14, 0, 1024)] + ((((nz * one) >> 16) * glow) >> 8)) * o.fall) >> 8;
      for (int32_t y = imax(0, a >> 8), z = imin(H_ - 1, (b - 1) >> 8); y <= z; y++) {
        const int32_t t = y * 256, cover = imin(b, t + 256) - imax(a, t), shade = (cover * (288 - (imax(0, t + 128 - y0) * 40 >> 8))) >> 8;
        if (y < lo || y > hi) {
          if (hi < 0) lo = y, hi = y - 1;
          while (lo > y) lo--, pale_[lo] = deep_[lo] = 0;
          while (hi < y) hi++, pale_[hi] = deep_[hi] = 0;
        }
        pale_[y] += m * shade, deep_[y] += n * shade;
      }
    }
    for (int32_t y = lo; y <= hi; y++) {
      const int32_t m = pale_[y] >> 8, n = deep_[y] >> 8;
      if (m + n < 90) continue;  // under what the panel shows
      if (m + n < 640) {         // two colours that low never add up to more than a channel holds
        const uint32_t u = PALE[m] + DEEP[n];
        PFCanvas::setPixel(x, y, (uint8_t)(u >> 16), (uint8_t)(u >> 8), (uint8_t)u);
      } else {
        const uint32_t u = PALE[imin(1023, m)], v = DEEP[imin(1023, n)];
        PFCanvas::setPixel(x, y, (uint8_t)imin(255, (int32_t)((u >> 16) + (v >> 16))), (uint8_t)imin(255, (int32_t)(((u >> 8) & 255) + ((v >> 8) & 255))), (uint8_t)imin(255, (int32_t)((u & 255) + (v & 255))));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace TurningIn
