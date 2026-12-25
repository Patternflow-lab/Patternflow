// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Highly Strung
// Author:  patternflow-lab
// Lineage: original, pattern round 706; ruled surfaces, after the string models Theodore Olivier built around 1830 to show how straight lines sweep out a hyperboloid
// Twin:    incoming/pattern-study/patterns/highly-strung.js (the JavaScript is the source of truth)
//
// The device's copy of Highly Strung, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs, eleven
// slow angles and the two angles the frames stand at. A frame has 7 to 98
// threads, each in eight pieces, or in sixteen while it is slack or plucked.
// The end of a piece takes about twenty-five multiplies and one division for
// the perspective, and a piece takes one more division for its slope. An LED
// a thread passes takes seven multiplies for the three LEDs it lights, and
// they are added into a 32 KB buffer from PSRAM. An LED on the panel then
// takes two lookups for its brightness and five multiplies for its colour,
// and a dark one takes none. No libm, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HighlyStrung {
const char* NAME = "Highly Strung";
const char* const KNOB_LABELS[4] = {"Frame", "Threads", "Belly", "Throat"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t HR = 14;       // half as high as the crown is, LEDs
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
static const int16_t MANY[5] = {7, 13, 26, 56, 98};          // threads, at the five whole settings of K2
static const int16_t BRIGHT[5] = {780, 620, 480, 350, 300};  // how bright one of them is, Q8
static const uint8_t FIRST[11] = {247, 48, 74, 86, 37, 79, 94, 134, 34, 216, 0};  // where the slow angles start, 256ths of a turn
static const uint32_t GO[11] = {1550000, 870000, 1310000, 1700000, 690000, 1090000, 1210000, 1970000, 530000, 1270000, 2600000};  // how far each goes in a tick, 2^32ths of a turn
static const uint32_t BACK[5] = {0x000000, 0x11212a, 0x2e505e, 0x628d96, 0xc6dad4};
static const uint32_t FRONT[5] = {0x000000, 0x2b2924, 0x897f6e, 0xd9ccb3, 0xfbf6e9};

float frameK = 0.0f, threadsK = 2.0f, bellyK = 0.0f, throatK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025], SOFT[257], GLOW[256], TAP[768];
static uint8_t TONE[2048];
static int32_t PART[2048];
static uint32_t LB[256], LF[256];
static uint32_t* L = nullptr;  // the light on each LED in the upper half, and how much of it comes from the front in the lower
static uint32_t ph[11];
static int32_t k_[4], want[4], rot, tw, pluck, beat, acc;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// the sine and cosine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t slow(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
static inline int32_t turn(int32_t a) { return ((a & 65535) ^ 32768) - 32768; }  // the short way round, half a turn either way

static void dye(const uint32_t* D, uint32_t* to) {
  for (int32_t v = 0; v < 256; v++) {
    const int32_t n = v >> 6, f = v & 63;
    to[v] = 0;
    for (int32_t s = 16; s >= 0; s -= 8) {
      const int32_t a = (D[n] >> s) & 255, b = (D[n + 1] >> s) & 255;
      to[v] |= (uint32_t)(a + (((b - a) * f) >> 6)) << s;
    }
  }
}

void setup() {
  if (!L) L = (uint32_t*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(uint32_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int32_t i = 0; i < 256; i++) GLOW[i] = 70 + 2662000 / ((110 + i) * (110 + i));  // the lamp's light by the square of the distance, sixteenths of a square LED
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t t = (i * 8 * 290) / (i * 8 + 340);  // how much light lies on an LED to how bright it is, so that a crossing of many threads never burns out
    TONE[i] = t < 255 ? t : 255;
    PART[i] = 524288 / (i * 8 + 4);
  }
  dye(BACK, LB);
  dye(FRONT, LF);
  for (int32_t e = 0; e < 256; e++) {  // a thread's light on the three LEDs under it, by where between them it runs, Q8
    const int32_t f = e - 128;
    TAP[e * 3] = (((128 - f) >> 1) + (((128 - f) * (128 - f)) >> 9)) >> 1;
    TAP[e * 3 + 2] = (((128 + f) >> 1) + (((128 + f) * (128 + f)) >> 9)) >> 1;
    TAP[e * 3 + 1] = 256 - TAP[e * 3] - TAP[e * 3 + 2];
  }
  fresh = true;
}

// The frame turns, and the twist follows it so that from every side the threads cross on the way down. A hoop only sways, and a crown keeps its twist.
static void aim(int32_t soft) {
  const int32_t k1 = k_[0] >> 8, spin = (int32_t)(ph[0] >> 16) + ((slow(1) * 13000) >> 14);
  rot = (rot + (turn((k1 < -128 ? (slow(9) * 5215) >> 14 : spin) - rot) >> soft)) & 65535;
  int32_t to;
  if (k1 < -128) to = (int32_t)(ph[8] >> 16);
  else if (k_[3] > 32768) to = 23500 + ((slow(3) * 3000) >> 14);
  else if (k1 > 128) to = 23800 + ((slow(3) * 2608) >> 14);
  else to = 32768 - ((sin16(spin * 2) * 11578) >> 14) + 3000 + ((slow(2) * 2600) >> 14);
  tw = (tw + (turn(to - tw) >> soft)) & 65535;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  for (int32_t i = 0; i < 11; i++) ph[i] += GO[i];
  aim(4);
  if (pluck) pluck -= (pluck >> 7) + 1, beat = (beat + 1220) & 65535;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &frameK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &threadsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bellyK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &throatK, 0.0f, 1.0f, 1.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(frameK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(threadsK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(bellyK * 256.0f + 0.5f), 0, 256) * 256;
  want[3] = clip(PFMath::ifloor(throatK * 256.0f + 0.5f), 0, 256) * 256;
  if (!L) return;
  if (fresh) {
    fresh = false;
    rot = tw = pluck = beat = acc = 0;
    for (int32_t i = 0; i < 11; i++) ph[i] = ((uint32_t)FIRST[i] << 24) + (esp_random() >> 8);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    aim(0);
  }
  if (input.btnPressed[0]) pluck = 2048, beat = 0;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) step();
}

static inline void swap(int32_t& a, int32_t& b) {
  const int32_t t = a;
  a = b, b = t;
}
// One piece of a thread, from one place to another, Q8 LED. v is its light and g how near it is.
static void line(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t v0, int32_t v1, int32_t g0, int32_t g1) {
  const int32_t dx = x1 - x0, dy = y1 - y0;
  const bool steep = (dy < 0 ? -dy : dy) >= (dx < 0 ? -dx : dx);
  int32_t a0 = steep ? y0 : x0, a1 = steep ? y1 : x1, b0 = steep ? x0 : y0, b1 = steep ? x1 : y1;
  if (a0 > a1) swap(a0, a1), swap(b0, b1), swap(v0, v1), swap(g0, g1);
  const int32_t n = a1 - a0, far = steep ? FRAME_H : FRAME_W, wide = steep ? FRAME_W : FRAME_H, on = steep ? FRAME_W : 1, over = steep ? 1 : FRAME_W;
  int32_t a = (a0 + 255) >> 8, end = (a1 + 255) >> 8;
  if (a < 0) a = 0;
  if (end > far) end = far;
  if (n < 8 || a >= end) return;
  const int32_t rec = 268435456 / n, at = a * 256 - a0;
  const int32_t db = ((b1 - b0) * rec) >> 14, dv = ((v1 - v0) * (rec >> 6)) >> 6, dg = ((g1 - g0) * (rec >> 6)) >> 6;
  int32_t b = b0 * 64 + ((db * (at >> 4)) >> 4) + 8192, v = v0 * 256 + ((dv >> 4) * (at >> 4)), g = g0 * 256 + ((dg >> 4) * (at >> 4));
  for (int32_t i = a * on; a < end; a++, i += on, b += db, v += dv, g += dg) {
    const int32_t c = b >> 14, vv = v >> 8, gg = clip(g >> 8, 0, 256);
    if (c < 0 || c >= wide || vv <= 0) continue;
    const int16_t* t = TAP + ((b >> 6) & 255) * 3;
    uint32_t* to = L + i + c * over;
    int32_t w = (vv * t[1]) >> 7;
    to[0] += ((uint32_t)w << 16) + ((w * gg) >> 8);
    if (c) w = (vv * t[0]) >> 7, to[-over] += ((uint32_t)w << 16) + ((w * gg) >> 8);
    if (c < wide - 1) w = (vv * t[2]) >> 7, to[over] += ((uint32_t)w << 16) + ((w * gg) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!L) return;
  const int32_t k1 = k_[0] >> 8, k2 = k_[1] >> 8, belly = SOFT[k_[2] >> 8], throat = SOFT[clip((((k_[3] >> 8) - 15) * 272) >> 8, 0, 256)];
  const int32_t rosette = SOFT[clip(k1, 0, 256)], oval = SOFT[clip(-k1, 0, 256)];
  const int32_t kn = k2 >> 8 < 3 ? k2 >> 8 : 3, kf = k2 - kn * 256, few = mix(MANY[kn], MANY[kn + 1], kf), N = few + ((few * oval) >> 8) < 98 ? few + ((few * oval) >> 8) : 98;  // the hoop takes twice as many
  const int32_t each = (mix(BRIGHT[kn], BRIGHT[kn + 1], kf) * (256 - ((oval * 60) >> 8))) >> 8;
  // how the frame stands
  const int32_t lean = (((slow(5) * 3546) >> 14) * (((((256 - rosette) * (256 - oval)) >> 8) * (((256 - throat) * (256 - belly)) >> 8)) >> 8)) >> 8;
  const int32_t nod = mix(mix(mix(2295 + ((slow(4) * 1043) >> 14), 9909 + ((slow(3) * 3651) >> 14), rosette), 0, oval), 14811 + ((slow(4) * 1252) >> 14), throat);
  const int32_t cr = cos16(rot), sr = sin16(rot), cl = cos16(lean), sl = sin16(lean), cn = cos16(nod), sn = sin16(nod);
  const int32_t high = mix(mix(72 * 256 - belly * 10, HR * 256, rosette), 0, oval), far = mix(262, 819, throat);
  const int32_t flat = (mix(159, 0, rosette) * (256 - ((throat * 160) >> 8))) >> 8, pole = 256 - ((belly * 190) >> 8);  // 256 is a bar, 0 a ring
  const int32_t size = mix(23 * 256, 29 * 256, rosette);
  const int32_t wide = mix((((size * (256 + flat)) >> 8) * pole) >> 8, 30 * 256, oval), thin = mix((((size * (256 - flat)) >> 8) * pole) >> 8, 8 * 256, oval), tall = (58 * 256 * oval) >> 8;
  const int32_t wide1 = mix(thin, wide, oval), thin1 = mix(wide, thin, oval);
  const int32_t lx = 8192 + ((slow(7) * 3072) >> 14), ly = 16384 + ((slow(6) * 9216) >> 14), lit = (((each * (256 + (pluck >> 4))) >> 8) * (256 + ((oval + throat) >> 1))) >> 8;
  const int32_t dim = ((256 - oval) * (256 - rosette)) >> 9;
  const int32_t more = 256 + ((((slow(8) * 60) >> 14) * (256 - oval)) >> 8), less = 512 - more;  // one end is wider than the other, and which one changes
  const int32_t tie = (3500 * (256 - oval)) >> 8;  // how much they crowd to one side
  const int32_t M = belly || pluck ? 4 : 3, slide = (int32_t)(ph[10] >> 16);
  memset(L, 0, FRAME_W * FRAME_H * sizeof(uint32_t));
  for (int32_t i = 0; i < N; i++) {
    const int32_t e = (i * 65536) / N + slide, a = e + ((sin16(e - (int32_t)(ph[9] >> 16)) * tie) >> 14), b = a + ((a * oval) >> 8) + tw;
    const int32_t ca = cos16(a), sa = sin16(a), cb = cos16(b), sb = sin16(b);
    const int32_t x0 = (((ca * wide) >> 14) * more) >> 8, y0 = ((sa * tall) >> 14) - high, z0 = (((sa * thin) >> 14) * more) >> 8;
    const int32_t x1 = (((cb * wide1) >> 14) * less) >> 8, y1 = ((sb * tall) >> 14) + high, z1 = (((sb * thin1) >> 14) * less) >> 8;
    int32_t px = 0, py = 0, pv = 0, pg = 0;
    for (int32_t j = 0; j <= 1 << M; j++) {
      int32_t X = x0 + (((x1 - x0) * j) >> M), Z = z0 + (((z1 - z0) * j) >> M);
      const int32_t Y = y0 + (((y1 - y0) * j) >> M);
      if (M == 4) {
        const int32_t am = a + j * 1700;
        const int32_t off = (((belly * 34) * sin16(j * 2048)) >> 14) + ((((pluck * sin16(j * 6144)) >> 14) * sin16(beat + a * 2)) >> 14);
        X += (cos16(am) * off) >> 14, Z += (sin16(am) * off) >> 14;
      }
      const int32_t x = (X * cr - Z * sr) >> 14, z2 = (X * sr + Z * cr) >> 14, y = (Y * cn - z2 * sn) >> 14, z = (Y * sn + z2 * cn) >> 14;
      const int32_t deep = 4096 - ((z * far) >> 12), p = 16777216 / (deep > 820 ? deep : 820);
      const int32_t qx = 8192 + ((((x * cl - y * sl) >> 14) * p) >> 12), qy = 16384 + ((((x * sl + y * cl) >> 14) * p) >> 12);
      const int32_t g = SOFT[clip(((z + 7168) * 73) >> 12, 0, 256)];
      const int32_t ex = clip((qx - lx) >> 6, -300, 300), ey = clip(((qy - ly) * 205) >> 14, -300, 300), ez = z >> 6, d = (ex * ex + ey * ey + ez * ez) >> 8;
      int32_t v = (((GLOW[d < 255 ? d : 255] * (128 + ((128 * g) >> 8))) >> 8) * lit) >> 8;
      if (!j || j == 1 << M) v -= (v * dim) >> 8;
      if (j) line(px, py, qx, qy, pv, v, pg, g);
      px = qx, py = qy, pv = v, pg = g;
    }
  }
  const uint32_t* p = L;
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++, p++) {
      int32_t l = *p >> 16, n = *p & 65535;
      if (l < 8) continue;
      if (l > 16383) l >>= 2, n >>= 2;
      const int32_t t = TONE[l >> 3], q = (n * PART[l >> 3]) >> 11, g = q < 256 ? q : 256;
      const int32_t u = (t * (184 + ((72 * g) >> 8))) >> 8;
      const uint32_t A = LB[u], B = LF[u];
      PFCanvas::setPixel(x, y, mix(A >> 16, B >> 16, g), mix((A >> 8) & 255, (B >> 8) & 255, g), mix(A & 255, B & 255, g));
    }
  PFCanvas::present();
}
}  // namespace HighlyStrung
