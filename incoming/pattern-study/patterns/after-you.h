// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: After You
// Author:  patternflow-lab
// Lineage: original, pattern round 708
// Twin:    incoming/pattern-study/patterns/after-you.js (the JavaScript is the source of truth)
//
// The device's copy of After You, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs and
// four angles by an add each and has one division. A frame works out the edge
// of every sheet on the panel, about twelve at the opening and 30 at most, at
// 65 places, or at 129 while the heart they come from is on the panel: two
// sines and three multiplies a place, and one more of each where K1 is off its
// middle. How bright a sheet is under a place comes from how steep the edge is
// there: eight multiplies and one lookup, with no root and no division, and
// none of it where the sheet is behind another. Each edge is kept no lower
// than the ones in front of it, so an LED starts at the sheet its neighbour
// showed and moves up or down from there, a step at most as a rule. An LED
// takes three multiplies to find how far it is under that edge and over the
// next, three for the light, its shadow and its colour, and four lookups. The
// one on an edge mixes two of those. Where an LED lies from the heart is a
// logarithm and an angle, one division, kept in 32 KB of PSRAM and worked out
// again only while K3 moves. The colours take 32 KB more. No libm, and nothing
// is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace AfterYou {
const char* NAME = "After You";
const char* const KNOB_LABELS[4] = {"Reach", "Sheets", "Heart", "Cloth"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t MOST = 30, BINS = 128;  // sheets on the panel at once, and places their edges are worked out at all round the heart. While it is off the panel half as many will do.
static const int16_t GAP[5] = {2176, 1680, 1216, 800, 544};  // from one sheet to the next at the five whole settings of K2, in 64ths of an LED
constexpr int32_t RISE = 1600;  // how fast they come up, 270 to an LED a second
static const int16_t HEART[9] = {0, 10, 24, 40, 58, 76, 95, 115, 136};  // how far under the middle of the panel they come from, in LEDs, over the lower half of K3
static const uint32_t FAR_[6] = {0x000000, 0x0a1812, 0x184a38, 0x388a68, 0x74c89c, 0xd0f2d8};
static const uint32_t MID_[6] = {0x000000, 0x130e20, 0x342850, 0x5e4888, 0xa288c4, 0xe6daf2};
static const uint32_t NEAR_[6] = {0x000000, 0x200e1e, 0x5c2652, 0xa85298, 0xdc94cc, 0xf6daf0};
static const uint32_t TURN[4] = {2300000, 2900000, 1300000, 340000};  // the slow angles, 2^32 to a turn: the two waves on an edge, the sway of the petals, and the light, which goes over from left to right and back in three and a half minutes
constexpr int32_t SHADES = 32, DEEP = 256, BODY = 1024;

float reachK = 0.0f, sheetsK = 2.0f, heartK = 0.0f, clothK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025], LOG[257], ATAN[257], PET[257], EASE[256];
static int16_t T[MOST + 1][BINS + 1];  // how high each sheet comes, along its edge
static uint16_t G[MOST + 1][BINS + 1];  // how bright it is there
static uint8_t HUE[MOST + 1][BINS + 1];  // and which of the colours it has
static int16_t RAW[BINS + 3], LX[BINS + 1], LY[BINS + 1];  // one edge by itself, and where the light is, as each place round the heart has it
static int16_t LOC[512], NEAR[512], LI[257], SH[257];
static int32_t DARK[MOST + 1], OFF[MOST + 1];
static uint32_t* DYE = nullptr;
static uint16_t* X = nullptr;  // where each LED lies: along the edges
static int16_t* Y = nullptr;  // and up from the heart
static uint32_t t_[4], id_;
static int32_t k_[4], want[4], acc, part_, rush, seen, half_, places_, deep_, size_, low_, high_;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// a division that rounds down
static inline int32_t down(int32_t a, int32_t b) {
  const int32_t q = a / b;
  return a % b != 0 && (a < 0) != (b < 0) ? q - 1 : q;
}
// the sine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t sl(int32_t i) { return (int32_t)(t_[i] >> 16); }

// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}
static inline int32_t lg(uint32_t n) {
  const int32_t k = 31 - __builtin_clz(n);
  const uint32_t m = k >= 16 ? n >> (k - 16) : n << (16 - k);
  const int32_t i = (m >> 8) & 255;
  return k * 4096 + LOG[i] + (((LOG[i + 1] - LOG[i]) * (int32_t)(m & 255)) >> 8);
}
// which way (x, y) lies, in 65536ths of a turn from straight up, to the right
static inline int32_t way(int32_t x, int32_t y) {
  const int32_t a = x < 0 ? -x : x, b = y < 0 ? -y : y, big = a > b ? a : b;
  if (!big) return 0;
  const int32_t q = (int32_t)(((uint32_t)(a > b ? b : a) << 16) / (uint32_t)big), i = q >> 8, t = i > 255 ? ATAN[256] : ATAN[i] + (((ATAN[i + 1] - ATAN[i]) * (q & 255)) >> 8);
  const int32_t o = a > b ? 16384 - t : t, u = y < 0 ? 32768 - o : o;
  return x < 0 ? -u : u;
}
// what is a sheet's own, from its number
static int32_t own(uint32_t id, uint32_t n) {
  uint32_t r = (id * 0x9e3779b1u) ^ ((n + 1) * 0x85ebca6bu);
  r = (r ^ (r >> 15)) * 0x2c1b3c6du;
  r = (r ^ (r >> 13)) * 0x297a2d39u;
  return (int32_t)((r ^ (r >> 16)) & 65535);
}
static int32_t gapOf(int32_t k2) {
  const int32_t at = imin(3, k2 >> 8);
  return mix(GAP[at], GAP[at + 1], k2 - at * 256);
}

// so much of one colour, in 256ths, and so much of another
static inline uint32_t shade(uint32_t a, uint32_t m, uint32_t b, uint32_t n) {
  return ((((a & 0xff00ff) * m + (b & 0xff00ff) * n) >> 8) & 0xff00ff) | ((((a >> 8) & 255) * m + ((b >> 8) & 255) * n) & 0xff00);
}
// how high sheet n comes at an LED
static inline int32_t topOf(int32_t n, int32_t b, int32_t f) {
  const int16_t* t = T[n] + b;
  return t[0] + (((t[1] - t[0]) * f) >> 8);
}
// the colour of sheet j so far below its edge, and how much of it a shadow leaves
static inline uint32_t dye(int32_t j, int32_t b, int32_t f, int32_t d, int32_t m) {
  const uint16_t* g = G[j] + b;
  const uint8_t* u = HUE[j] + b;
  return DYE[((u[0] + (((u[1] - u[0]) * f) >> 8)) >> 3) * DEEP + ((((LI[imin(256, d)] * (g[0] + (((g[1] - g[0]) * f) >> 8))) >> 8) * m) >> 16)];
}

void setup() {
  if (!X) X = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(uint16_t));
  if (!Y) Y = (int16_t*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(int16_t));
  if (!DYE) DYE = (uint32_t*)PFMem::alloc(SHADES * DEEP * sizeof(uint32_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  // the base-2 logarithm of 1 to 2, Q12, by squaring
  for (int32_t i = 0; i < 257; i++) {
    uint32_t v = (256 + i) * 64;
    int32_t l = 0;
    for (int32_t b = 2048; b; b >>= 1) {
      v = (v * v) >> 14;
      if (v >= 32768) v >>= 1, l += b;
    }
    LOG[i] = i == 256 ? 4096 : l;
    ATAN[i] = (i * (2097152 + 2847 * (256 - i))) >> 16;
    const int32_t u = i < 128 ? i * 2 : 512 - i * 2;
    PET[i] = (((u * (512 - u)) >> 8) * 5 + u * 3) * 16 - 16384;
  }
  if (DYE)
    for (int32_t h = 0; h < SHADES; h++)
      for (int32_t v = 0; v < DEEP; v++) {
        const int32_t p = v * 5 - (v * v) / 102, n = p >> 7, f = p & 127;
        uint32_t c = 0;
        for (int32_t s = 16; s >= 0; s -= 8) {
          const uint32_t *one = h < 16 ? FAR_ : MID_, *two = h < 16 ? MID_ : NEAR_;
          const int32_t w = h < 16 ? h * 16 : h * 17 - 271, a = mix((one[n] >> s) & 255, (two[n] >> s) & 255, w), b = mix((one[n + 1] >> s) & 255, (two[n + 1] >> s) & 255, w);
          c = c * 256 + (uint32_t)(a + (((b - a) * f) >> 7));
        }
        DYE[h * DEEP + v] = ((c >> 16) | ((c >> 8) & 255) | (c & 255)) > 7 ? c : 0;  // what is darker is left out
      }
  for (int32_t i = 0; i < 256; i++) EASE[i] = 65536 / root((4096 + i * i) * 16);  // one over the length of (1, i/64), Q8
  for (int32_t b = 0; b <= BINS; b++) T[0][b] = -20000;
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  for (int32_t i = 0; i < 4; i++) t_[i] += TURN[i];
  rush -= rush >> 6;
  part_ += ((RISE * (256 + (rush >> 4)) * 4) / gapOf(k_[1] >> 8)) >> 2;
  if (part_ >= 65536) part_ -= 65536, id_++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sheetsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &heartK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &clothK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(reachK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(sheetsK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(heartK * 256.0f + 0.5f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(clothK * 256.0f + 0.5f), -256, 256) * 256;
  if (fresh) {
    fresh = false;
    acc = 0, part_ = 0, rush = 0, seen = 999;
    for (int32_t i = 0; i < 3; i++) t_[i] = esp_random();
    t_[3] = 1u << 30;  // it opens with the light at the left
    id_ = esp_random() & 0xffff;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) rush = 32768;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) step();
}

// Where every LED lies: along an edge, and up from the middle of the panel. Only worked out again when K3 moves. Under the
// middle of K3 the heart comes up from below the panel to the middle of it, and over it goes round to the left.
static void chart(int32_t k3) {
  const int32_t i = (k3 + 256) >> 5, side = clip(k3, 0, 256), co = sin16(16384 - side * 64), si = sin16(side * 64);
  const int32_t deep = k3 < 0 ? HEART[i] * 16 + (((HEART[i + 1] - HEART[i]) * (k3 + 256 - i * 32)) >> 1) : HEART[8] * 16 + side * 4;
  const int32_t S = root(541696 + (deep < 2176 ? ((deep * deep) / 2176) * deep : deep * deep)), far = root(30 * 30 * 256 + deep * deep), ref = lg(far * far), per = (S * 355) >> 8;  // Q4 LED; Q12; and 64ths of an LED to one of the logarithm
  const int32_t half = deep > 1056 ? (way(24 + ((504 * co + 1016 * si) >> 14), deep - ((1016 * co + 504 * si) >> 14) - 24) + 95) & ~31 : 32768, places = deep > 1056 ? BINS >> 1 : BINS, bins = (places * 65536) / (2 * half);
  int32_t low = 16000, high = -16000;
  for (int32_t y = 0, p = 0; y < FRAME_H; y++) {
    const int32_t v = 1016 - y * 16;
    for (int32_t x = 0; x < FRAME_W; x++, p++) {
      const int32_t u = x * 16 - 504, dx = (u * co - v * si) >> 14, dy = deep + ((v * co + u * si) >> 14), l = lg(dx * dx + dy * dy + 40) - ref, h = clip((l * per) >> 12, -16000, 16000);
      Y[p] = h;
      if (h < low) low = h;
      if (h > high) high = h;
      X[p] = clip(((way(dx, dy) + half) * bins) >> 8, 0, places * 256 - 1);
    }
  }
  half_ = half, deep_ = deep, size_ = S, places_ = places, low_ = low, high_ = high;
  // how large an LED of height is on the panel there, Q8, by height in steps of one LED. The height is a logarithm, so this is its power.
  const uint32_t more = (65536 + 1048576 / S) >> 1, less = (65536 - 1048576 / S) >> 1, one = (far * 4096) / S;  // Q15, Q15, Q12
  uint32_t v = one, w = one;
  for (int32_t j = 0; j < 255; j++) {
    LOC[256 + j] = clip(v >> 4, 4, 1024), LOC[256 - j] = clip(w >> 4, 4, 1024);
    v = imin(16384, (v * more) >> 15), w = (w * less) >> 15;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!X || !Y || !DYE) {
    PFCanvas::present();
    return;
  }
  const int32_t k1 = k_[0] >> 8, k2 = k_[1] >> 8, k3 = k_[2] >> 8, k4 = k_[3] >> 8;
  if (k3 != seen) chart(k3), seen = k3;
  const int32_t gap = gapOf(k2), gapLed = gap >> 6, deep = deep_, half = half_, places = places_, arc = (2 * half) / places;
  // how many waves an edge has in a turn round the heart, Q8. Whole numbers while the heart is on the panel.
  const int32_t wide = imax(1024, deep), m0 = wide >> 2, m1 = (wide * 3) >> 2, m2 = (wide * 5) >> 2, mp = (wide * 7) >> 2;
  const int32_t flat = clip(-k1, 0, 256), tall = clip(k1, 0, 256);
  const int32_t roll = mix(140, 70, clip((1280 - deep) >> 2, 0, 256));
  const int32_t amp = mix(mix((gap * roll) >> 8, (gap * 8) >> 8, flat), (gap * 30) >> 8, tall), tilt = (((gap * 700) >> 8) * flat) >> 8, pet = (((gap * 210) >> 8) * tall) >> 8, stray = (gap * 60) >> 8;
  const int32_t most = ((amp * 290) >> 8) + tilt + pet + (stray >> 1) + 8;
  // the light by how far below the edge, in quarters of an LED: the same all the way down, or only a thread
  const int32_t thread = clip(-k4, 0, 256), mist = clip(((k4 - 16) * 274) >> 8, 0, 256), fill = imax(5, gapLed);
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t z = (i * 256) / (4 * fill);
    const int32_t line = i < 4 ? 1000 : clip(1000 - (i - 4) * 250, 0, 1000);
    LI[i] = mix(BODY, line, thread);
    // and by how far above the edge of the sheet in front, in 256ths of the way to the next one: the shadow it throws, or the light that comes up behind it
    SH[i] = mix(mix(256 - 60416 / (256 + ((z * z * 3) >> 8)), 256, thread), 20 + 60416 / (256 + ((z * z * 5) >> 10)), mist);
  }
  // the first sheet that can show at the lowest place on the panel, or as low as there are sheets for: right at the heart they are smaller than an LED
  const int32_t least = imax(low_, high_ + 2 * most - (MOST - 3) * gap), under = down(least - most, gap) - 1, base = under * gap + ((part_ * gap) >> 16);
  const int32_t many = imin(MOST, down(high_ + most - base, gap) + 2);
  // how high the sheets come along their edges, each no lower than the ones in front of it, so that the first to come over an LED is the one it shows
  const int32_t bright = 36 + (rush >> 12);
  // where the light comes from, from straight above, as each place round the heart has it. It stays at the sides for most of the time: from above, every sheet is green
  const int32_t sun = clip((sin16(sl(3)) * 26) >> 4, -16384, 16384), from = -((((sun * 11000) >> 14) * (256 - (flat >> 1))) >> 8), amb = mix(20 + (flat >> 3) + (tall >> 3), 90, clip((1280 - deep) >> 2, 0, 256)), gain = 330 + (((sun < 0 ? -sun : sun) * 110) >> 14);
  const bool whole = places == BINS;
  for (int32_t b = 0; b <= places; b++) {
    const int32_t an = from - (b * arc - half);
    LX[b] = sin16(an), LY[b] = sin16(an + 16384);
  }
  const int32_t lean = 16777216 / imax(1, (size_ * arc) / 1304);  // a rise of one over two places, as a slope, Q24
  for (int32_t j = 1; j <= many; j++) {
    const uint32_t id = id_ - (uint32_t)under - (uint32_t)j + 1;
    const int32_t a1 = own(id, 0) + sl(0), a2 = own(id, 1) - sl(1), a3 = own(id, 2), side = (int32_t)(id & 1) * 32768 + ((own(id, 3) - 32768) >> 3) + (sin16(sl(2) + a3) >> 2);
    const int32_t top = base + j * gap - gap + (((own(id, 4) - 32768) * stray) >> 16);
    const int16_t* last = T[j - 1];
    int16_t* to = T[j];
    for (int32_t b = 0; b <= places; b++) {
      const int32_t an = b * arc - half;
      int32_t h = (((sin16(((an * m1) >> 8) + a1) * 190 + sin16(((an * m2) >> 8) + a2) * 100) >> 8) * amp) >> 14;
      if (pet) h += (PET[((((an * mp) >> 8) + side) >> 8) & 255] * pet) >> 14;
      if (tilt) h += (sin16(((an * m0) >> 8) + a3 + sl(1)) * tilt) >> 14;
      RAW[b + 1] = h;
      to[b] = imax(last[b], top + h);
    }
    const int32_t lit = (clip(180 + (top >> 8), 160, 206) + (own(id, 5) >> 10)) * bright, tone = clip(128 - (top >> 5) + ((own(id, 6) - 32768) >> 9), 0, 255) * 210;  // orchid near the heart, green far from it
    const int32_t room = clip(((gap * LOC[clip(top >> 6, -256, 255) + 256]) >> 9) - 64, 0, 256), hard = (gain * room) >> 8, soft = mix(230, amb, room);  // a sheet only two or three LEDs wide has no sides to it
    // one place more at either end, round the heart or straight on
    RAW[0] = whole ? RAW[places] : RAW[1] * 2 - RAW[2], RAW[places + 2] = whole ? RAW[2] : RAW[places + 1] * 2 - RAW[places];
    OFF[j] = (256 - clip(((gap * LOC[clip(top >> 6, -256, 255) + 256]) >> 7) - 256, 0, 256)) >> 2;  // and too little room for a shadow
    int32_t best = 0;
    bool was = true;  // whether it comes over the ones in front at the place before
    for (int32_t b = 0; b <= places; b++) {
      const bool now = to[b] > last[b], shows = was || now || b == places || to[b + 1] > last[b + 1];
      was = now;
      if (!shows) continue;
      // how squarely the light falls on the edge there: a rising edge faces left and a falling one right
      const int32_t t = clip(((RAW[b + 2] - RAW[b]) * lean) >> 16, -1023, 1023), c = (((LY[b] * 256 - t * LX[b]) >> 8) * EASE[(t < 0 ? -t : t) >> 2]) >> 8, w0 = clip((16384 + c) >> 7, 0, 256), w = (w0 * w0) >> 8;
      const int32_t g = imin(16383, (lit * (soft + ((w * hard) >> 8))) >> 8);  // no more than the last of the shades
      G[j][b] = g;
      if (g > best) best = g;
      HUE[j][b] = clip(((tone + (256 - w) * 370) >> 8) - 140, 0, 255);
    }
    // with K4 under its middle, from here down it is too dark to show, however the light falls on it
    int32_t d = 257;
    for (int32_t s = thread ? 128 : 0; s; s >>= 1)
      if (d - s > 0 && (LI[d - s - 1] * best) >> 16 < 7) d -= s;
    DARK[j] = d < 257 ? d << 12 : 0x7fffffff;
  }
  // the same, but an edge is never softer than a third of the way to the next one
  const int32_t fine = 49152 / gap;
  for (int32_t i = 0; i < 512; i++) NEAR[i] = imax(fine, LOC[i]);
  const uint16_t* xp = X;
  const int16_t* yp = Y;
  int32_t j = 1;
  const int16_t* tp = T[1];  // the rows of that sheet
  const uint16_t* gp = G[1];
  const uint8_t* hp = HUE[1];
  int32_t off = OFF[1];
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++) {
      const int32_t h = imax(least, *yp++), u = *xp++, b = u >> 8, f = u & 255;
      // most LEDs show the sheet the one before them did
      const int16_t* t_ = tp + b;
      int32_t t = t_[0] + (((t_[1] - t_[0]) * f) >> 8), under_ = t_[-BINS - 1] + (((t_[-BINS] - t_[-BINS - 1]) * f) >> 8);
      if (t <= h || under_ > h) {
        while (t <= h && j < many) j++, under_ = t, t = topOf(j, b, f);
        while (under_ > h && j > 1) j--, t = under_, under_ = topOf(j - 1, b, f);
        tp = T[j], gp = G[j], hp = HUE[j], off = OFF[j];
        if (t <= h) continue;
      }
      const int32_t near = (t - h) * NEAR[(h >> 6) + 256];
      int32_t v = (gp[b] + (((gp[b + 1] - gp[b]) * f) >> 8)) * (BODY >> 8);
      if (thread) {
        if (near >= DARK[j]) continue;
        v = (LI[imin(256, near >> 12)] * v) >> 10;
      }
      uint32_t c = DYE[((hp[b] + (((hp[b + 1] - hp[b]) * f) >> 8)) >> 3) * DEEP + ((v * SH[imin(256, ((h - under_) >> 4) + off)]) >> 16)];
      if (near < 16384) {
        // an LED on an edge shows some of the sheet behind as well
        const int32_t e = t - h, loc = NEAR[(h >> 6) + 256];
        int32_t k = j + 1, v = 0;
        while (k <= many && (v = topOf(k, b, f) - h) <= e) k++;
        c = shade(c, near >> 6, k <= many ? dye(k, b, f, (v * loc) >> 12, SH[OFF[k]]) : 0, 256 - (near >> 6));
      }
      if (c) PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  PFCanvas::present();
}
}  // namespace AfterYou
