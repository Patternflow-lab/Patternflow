// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Highly Strung
// Author:  patternflow-lab
// Lineage: original, pattern round 706; ruled surfaces, after the string models Theodore Olivier built around 1830 to show how straight lines sweep out a hyperboloid; new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/highly-strung.js (the JavaScript is the source of truth)
//
// The device's copy of Highly Strung, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs, eleven
// slow angles and the two angles the frames stand at. A frame has 6 to 60
// threads, each in eight pieces, or in sixteen while they shake from a tap and
// in twenty-four while K1 is over 0. The end of a piece takes about
// thirty multiplies and one division for the perspective, and a piece takes
// one more division for its slope. An LED a thread passes takes a lookup and
// two multiplies for each of the five LEDs it lights, and they are added into a
// 32 KB buffer from PSRAM. An LED on the panel then takes four lookups and four
// multiplies for its colour, and a dark one takes none. No libm, and nothing is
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

namespace HighlyStrung {
const char* NAME = "Highly Strung";
const char* const KNOB_LABELS[4] = {"Twist", "Threads", "Colour", "Lean"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int JOINTS = 25;       // the most a thread has
static const int16_t MANY[5] = {6, 10, 17, 28, 60};           // threads, at the five whole settings of K2
static const int16_t BRIGHT[5] = {1000, 920, 800, 720, 620};  // how bright one of them is, Q8
constexpr int32_t ROUND = 27500;  // how far round K1 takes the rings before they become bars, of 65536
static const uint8_t FIRST[11] = {247, 48, 74, 86, 37, 79, 94, 134, 34, 216, 0};  // where the slow angles start, 256ths of a turn
static const int32_t GO[11] = {930000, 510000, 500000, 670000, 520000, 670000, 800000, 2290000, 400000, 600000, -280000};  // how far each goes in a tick, 2^32ths of a turn
// The colours at five settings of K3, each from dark to light, for the near side and for the far. Neighbours are near in hue, so that no colour on the way between two of them is grey.
static const uint32_t NEAR[5][5] = {
    {0x000000, 0x0c2e5c, 0x1868b0, 0x38ace0, 0x7cd8f6},  // azure, aqua
    {0x000000, 0x241a5e, 0x5c3cb4, 0xaa62dc, 0xd496f0},  // violet, orchid
    {0x000000, 0x311346, 0x8f2e6d, 0xd16b55, 0xeed19c},  // violet, magenta, orange, gold
    {0x000000, 0x4a1030, 0xb0303a, 0xe07a30, 0xf2cf70},  // crimson, orange, gold
    {0x000000, 0x5a2408, 0xc06018, 0xeba02c, 0xf8e088},  // rust, amber, gold
};
static const uint32_t FAR[5][5] = {
    {0x000000, 0x122690, 0x2340b8, 0x4a74d8, 0xa9c4f0},  // deep blue
    {0x000000, 0x20209a, 0x3a3cc0, 0x6c78dc, 0xbcc8f0},  // blue
    {0x000000, 0x2c2290, 0x4f3cb8, 0x8875d0, 0xcbc1ea},  // indigo, violet, lavender
    {0x000000, 0x501a72, 0x84309c, 0xa85ab8, 0xdab0e0},  // purple
    {0x000000, 0x74102e, 0xa81e40, 0xcc4c60, 0xeaa8a8},  // crimson
};
static const uint8_t SQUARE[4] = {64, 58, 47, 36};  // a slanting thread is nearer to the LEDs beside it than they are apart: the square of that, Q6

float twistK = 0.0f, threadsK = 2.0f, colourK = 0.0f, leanK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025], SOFT[257], GLOW[256];
static uint8_t TONE[2048];
static uint8_t EDGE[4 * 256 * 5];  // a thread's light on the five LEDs across it, by how far it slants and where between them it runs, Q7
static uint32_t LN[256], LF[256];  // brightness to colour, near and far, as K3 stands
static uint32_t* L = nullptr;  // the light of the near threads on each LED in the upper half, and of the far ones in the lower
static uint32_t ph[11];
static int32_t k_[4], want[4], rot, tw, way, hueAt, pluck, beat, acc;
static int32_t JF[JOINTS], JC[JOINTS], JS[JOINTS], JP[JOINTS];
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t span(int32_t a, int32_t b) { return a > b ? a + ((b * 3) >> 3) : b + ((a * 3) >> 3); }  // about the root of the sum of their squares
// the sine and cosine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t slow(int32_t i) { return sin16((int32_t)(ph[i] >> 16)); }
static inline int32_t turn(int32_t a) { return ((a & 65535) ^ 32768) - 32768; }  // the short way round, half a turn either way
static inline int32_t knob(int32_t i) { return (k_[i] + 128) >> 8; }

static void dye(uint32_t* to, const uint32_t D[5][5], int32_t k) {
  const int32_t n = least(3, k >> 7), t = (k - n * 128) * 2;
  const uint32_t *A = D[n], *B = D[n + 1];
  memset(to, 0, 256 * sizeof(uint32_t));
  for (int32_t s = 0; s < 24; s += 8)
    for (int32_t i = 0; i < 4; i++) {
      const int32_t a = mix((A[i] >> s) & 255, (B[i] >> s) & 255, t), b = mix((A[i + 1] >> s) & 255, (B[i + 1] >> s) & 255, t);
      for (int32_t f = 0; f < 64; f++) to[i * 64 + f] |= (uint32_t)(a + (((b - a) * f) >> 6)) << s;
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
  for (int32_t i = 0; i < 256; i++) GLOW[i] = 64 + 2855600 / ((110 + i) * (110 + i));  // the lamp's light by the square of the distance, sixteenths of a square LED
  for (int32_t i = 0; i < 2048; i++) TONE[i] = least(255, (i * 2320) / (i * 8 + 420));  // how much light lies on an LED to how bright it is, so that a crossing of many threads never burns out
  for (int32_t n = 0; n < 4; n++)
    for (int32_t f = 0; f < 256; f++)
      for (int32_t i = 0; i < 5; i++) {
        const int32_t d = (i - 2) * 256 + 128 - f, q = 256 - (d * d * SQUARE[n]) / 110920, t = q > 0 ? (q * q) >> 8 : 0;
        EDGE[(n * 256 + f) * 5 + i] = (t * t * 120) >> 16;
      }
  hueAt = -1;
  fresh = true;
}

// The frames turn, and the twist between them follows so that from every side the threads cross on the way up.
// Half a turn one way is half a turn the other. With K1 off its rest the bundle keeps to the way it is on, and never passes through its own middle.
static void aim(int32_t soft) {
  const int32_t k1 = knob(0), spin = (int32_t)(ph[0] >> 16) + ((slow(1) * 13000) >> 14);
  rot = (rot + (turn(spin - rot) >> soft)) & 65535;
  int32_t to = 35768 - ((sin16(spin * 2) * 11578) >> 14) + ((slow(2) * 2600) >> 14);
  if (!soft || (!k1 && !pluck)) way = to > 32768 ? -1 : 1;
  if (k1) to = way < 0 ? most(to, 33768) : least(to, 31768);
  tw += (to - tw) >> soft;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  for (int32_t i = 0; i < 11; i++) ph[i] += (uint32_t)GO[i];
  aim(4);
  if (pluck) pluck -= (pluck >> 7) + 1, beat = (beat + 1220) & 65535;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &threadsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &colourK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &leanK, 0.0f, 1.0f, 1.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(twistK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(threadsK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(colourK * 256.0f + 0.5f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(leanK * 256.0f + 0.5f), 0, 256) * 256;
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
// Its light lies over the five LEDs across it, by where between them it runs, so a thread slides and never hops, and a slanting one does not break into steps.
static void line(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t v0, int32_t v1, int32_t g0, int32_t g1) {
  const bool steep = mag(y1 - y0) >= mag(x1 - x0);
  int32_t a0 = steep ? y0 : x0, a1 = steep ? y1 : x1, b0 = steep ? x0 : y0, b1 = steep ? x1 : y1;
  if (a0 > a1) swap(a0, a1), swap(b0, b1), swap(v0, v1), swap(g0, g1);
  const int32_t n = a1 - a0, far = steep ? FRAME_H : FRAME_W, wide = steep ? FRAME_W : FRAME_H, on = steep ? FRAME_W : 1, over = steep ? 1 : FRAME_W;
  int32_t a = (a0 + 255) >> 8, end = (a1 + 255) >> 8;
  if (a < 0) a = 0;
  if (end > far) end = far;
  if (n < 8 || a >= end) return;
  const int32_t rec = 268435456 / n, at = a * 256 - a0;
  const int32_t db = ((b1 - b0) * rec) >> 14, dv = ((v1 - v0) * (rec >> 6)) >> 6, dg = ((g1 - g0) * (rec >> 6)) >> 6;
  const uint8_t* edge = EDGE + least(3, mag(db) >> 12) * 1280;
  int32_t b = b0 * 64 + ((db * (at >> 4)) >> 4) + 8192, v = v0 * 256 + ((dv >> 4) * (at >> 4)), g = g0 * 256 + ((dg >> 4) * (at >> 4));
  for (int32_t i = a * on; a < end; a++, i += on, b += db, v += dv, g += dg) {
    const int32_t c = b >> 14, vv = v >> 8;
    if (c < -2 || c > wide + 1 || vv <= 0) continue;
    // the light of the near side in the upper half of the word, and of the far side in the lower
    const uint32_t near = (uint32_t)(vv * clip(g >> 8, 0, 256)) >> 8, away = vv - near;
    const uint8_t* e = edge + ((b >> 6) & 255) * 5;
    int32_t q = c > 1 ? 0 : 2 - c;
    const int32_t end5 = c < wide - 2 ? 5 : wide + 2 - c;
    for (uint32_t* to = L + i + (c + q - 2) * over; q < end5; q++, to += over) *to += (((near * e[q]) >> 7) << 16) + ((away * e[q]) >> 7);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!L) return;
  const int32_t k1 = knob(0), k2 = knob(1), hue = knob(2) + 256, k4 = knob(3);
  if (hueAt != hue) hueAt = hue, dye(LN, NEAR, hue), dye(LF, FAR, hue);
  // K1 winds. Up to a half of the way to the opening the frames are rings, and the threads cross in front and behind like the legs of a stool; from there to the opening the rings become bars and the waist closes; past it the bundle is wound on round itself.
  const int32_t first = clip(512 + k1 * 2, 0, 256), bars = clip(256 + k1 * 2, 0, 256), wind = clip(k1, 0, 256);
  const int32_t kn = least(3, k2 >> 8), kf = k2 - kn * 256, sum = mix(MANY[kn], MANY[kn + 1], kf);
  const int32_t N = sum - ((most(0, sum - 17) * wind * 5) >> 12);  // wound on, a sheet is narrower and closes with fewer
  const int32_t each = mix(BRIGHT[kn], BRIGHT[kn + 1], kf), loose = least(3500, N * 210);  // how far a thread strays from its place among the others; a few stand evenly
  // how the bundle stands
  const int32_t twist = way < 0 ? tw - 65536 : tw;
  const int32_t still = 24 + ((bars * 232) >> 8);  // with no twist in them the threads hang nearly plumb
  const int32_t lean = ((((slow(5) * 3200) >> 14) * (((256 - ((k4 * 200) >> 8)) * still) >> 8)) >> 8) - (((k4 - 15) * 5600) >> 8), nod = ((2295 + ((slow(4) * 1043) >> 14)) * (96 + ((bars * 160) >> 8))) >> 8;
  const int32_t cl = cos16(lean), sl = sin16(lean), cn = cos16(nod), sn = sin16(nod);
  // the frames: 256 is a bar and 0 a ring, and one end is wider than the other, and which one changes
  const int32_t flat = (160 * bars) >> 8, size = 24 * 256 - bars - wind * 9;
  const int32_t wide = (size * (256 + flat)) >> 8, thin = (size * (256 - flat)) >> 8, more = 256 + ((((slow(8) * 60) >> 14) * still) >> 8), less = 512 - more;
  const int32_t part = (bars * (256 - wind)) >> 8, bar = (way * 16384 * part) >> 8, all = wind ? (twist * part) >> 8 : mix((way * ROUND * first) >> 8, twist, bars), off = all - bar, mid = all >> 1;
  const int32_t cb = cos16(bar), sb = sin16(bar);
  // The waist is nearer the frame that is seen end on. A quarter of that is taken back while the bundle stands, and all of it once it lies down.
  const int32_t c0 = mag(cos16(rot)), s0 = mag(sin16(rot)), w0 = span((wide >> 6) * c0, (thin >> 6) * s0) >> 8, w1 = span((wide >> 6) * s0, (thin >> 6) * c0) >> 8;
  const int32_t waist = ((w0 - w1) * 256) / (w0 + w1 + 1);
  const int32_t lift = (((waist * 72 * part) >> 8) * (64 + ((192 * k4) >> 8))) >> 8;
  // the light: a lamp that wanders, and more on the near side
  const int32_t lx = 8192 + ((slow(7) * 3072) >> 14), ly = 16384 + ((slow(6) * 9216) >> 14), lit = (((each * (256 + (pluck >> 4))) >> 8) * (256 + (((256 - bars) * 40) >> 8))) >> 8;
  const int32_t cage = ((256 - bars) * 24) >> 8, back = 90 - cage, front = 166 + cage;
  const int32_t M = wind ? 24 : pluck ? 16 : 8, run = 280 + ((90 * (256 - wind)) >> 8), slide = (int32_t)(ph[10] >> 16);  // the threads run on past their frames
  // what each joint of a thread shares with the same joint of the others: how far up it is, how far round it is wound, and how it shakes
  for (int32_t j = 0; j <= M; j++) {
    const int32_t f = (j * 512) / M - 256, r = rot + ((f * wind * way * 7) >> 3);
    JF[j] = (f * run) >> 8, JC[j] = cos16(r), JS[j] = sin16(r);
    JP[j] = sin16((f + 256) * 192);
  }
  memset(L, 0, FRAME_W * FRAME_H * sizeof(uint32_t));
  for (int32_t i = 0; i < N; i++) {
    const int32_t e = (i * 65536) / N + slide, a = e + ((sin16(e - (int32_t)(ph[9] >> 16)) * loose) >> 14), b = a + off, d = a + mid;
    const int32_t x0 = (((cos16(a) * wide) >> 14) * more) >> 8, z0 = (((sin16(a) * thin) >> 14) * more) >> 8;
    const int32_t xx = (((cos16(b) * wide) >> 14) * less) >> 8, zz = (((sin16(b) * thin) >> 14) * less) >> 8;
    const int32_t x1 = (xx * cb - zz * sb) >> 14, z1 = (xx * sb + zz * cb) >> 14, cd = cos16(d), sd = sin16(d);
    const int32_t mx = (x0 + x1) >> 1, dx = (x1 - x0) >> 1, mz = (z0 + z1) >> 1, dz = (z1 - z0) >> 1, shake = (pluck * sin16(beat + a * 2)) >> 14;
    int32_t px = 0, py = 0, pv = 0, pg = 0;
    for (int32_t j = 0; j <= M; j++) {
      const int32_t f = JF[j], out = (shake * JP[j]) >> 14;
      const int32_t X = mx + ((dx * f) >> 8) + ((cd * out) >> 14), Z = mz + ((dz * f) >> 8) + ((sd * out) >> 14), Y = 72 * f - lift;
      const int32_t x = (X * JC[j] - Z * JS[j]) >> 14, u = (X * JS[j] + Z * JC[j]) >> 14, y = (Y * cn - u * sn) >> 14, z = (Y * sn + u * cn) >> 14;
      const int32_t p = 16777216 / most(820, 4096 - ((z * 262) >> 12));
      const int32_t qx = 8192 + ((((x * cl - y * sl) >> 14) * p) >> 12), qy = 16384 + ((((x * sl + y * cl) >> 14) * p) >> 12);
      const int32_t g = SOFT[clip(((z + 7168) * 73) >> 12, 0, 256)];
      const int32_t ex = clip((qx - lx) >> 6, -300, 300), ey = clip(((qy - ly) * 205) >> 14, -300, 300), ez = z >> 6;
      const int32_t v = (((GLOW[least(255, (ex * ex + ey * ey + ez * ez) >> 8)] * (back + ((front * g) >> 8))) >> 8) * lit) >> 8;
      if (j) line(px, py, qx, qy, pv, v, pg, g);
      px = qx, py = qy, pv = v, pg = g;
    }
  }
  // The near threads cover the far ones: where they are bright little of the far light comes through, and where they are not the two add up.
  const uint32_t* p = L;
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++, p++) {
      if (!*p) continue;
      const int32_t u = TONE[least(2047, *p >> 19)], k = 256 - u;
      const uint32_t A = LN[u], B = LF[TONE[least(2047, ((*p & 65535) * 35) >> 9)]];
      if (!A && !B) continue;
      PFCanvas::setPixel(x, y, least(255, (A >> 16) + (((B >> 16) * k) >> 8)), least(255, ((A >> 8) & 255) + ((((B >> 8) & 255) * k) >> 8)), least(255, (A & 255) + (((B & 255) * k) >> 8)));
    }
  PFCanvas::present();
}
}  // namespace HighlyStrung
