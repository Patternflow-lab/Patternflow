// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rolled into One
// Author:  patternflow-lab
// Lineage: original, pattern round 707
// Twin:    incoming/pattern-study/patterns/rolled-into-one.js (the JavaScript is the source of truth)
//
// The device's copy of Rolled into One, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs and
// eight angles by an add each. A frame has 2 to 16 glasses, five at the
// opening. A glass takes about ten sines, seven divisions and a table of up to
// 385 places for how its light falls off from the rim, about ten multiplies a
// place. Each LED under it then takes three multiplies and two lookups, and
// two multiplies and a lookup more where K4 makes the glass solid. The dark
// middle of a glass is stepped over. The light is added up in a 32 KB buffer
// from PSRAM. An LED on the panel then takes four lookups and five multiplies
// for its colour, and a dark one takes none. No libm, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace RolledIntoOne {
const char* NAME = "Rolled into One";
const char* const KNOB_LABELS[4] = {"Edge", "Company", "Apart", "Body"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t MOST = 16;  // glasses
constexpr int32_t ROUND = 3744;  // where the light a tap sends round has come to rest on the last one
constexpr int32_t FAR_ = 384;  // the light of a glass is known out to here, 256 is its rim
static const int16_t MANY[5] = {512, 896, 1280, 1664, 2048};  // how many, at the five whole settings of K2, Q8
constexpr int32_t BIG = 10100, PUFF = 1300;  // half width of the largest, Q8 LED, and how much it grows and shrinks
constexpr int32_t TALL = 184;  // how they are stretched to stand on a tall panel: a width over a height, Q8
constexpr int32_t PANE = 7600;  // and of the largest square one
constexpr int32_t SMALL = 1500;  // and where the row of them ends
constexpr int32_t UNEVEN = 95;  // how far a width strays from its place in the row, in 256ths of the step between two
constexpr int32_t LAG = 3400, CURL = 5200;  // how far a glass rolls behind the one round it, in 65536ths of a turn, and how much that goes up and down
constexpr int32_t DWELL = 4200;  // how much longer they stay at the foot and at the top than at the sides
constexpr int32_t ROCK = 7000;  // how far they swing to and fro as they go
// the slow angles: the drift to the side and up, the light on the columns, which widths stray, the bend of the columns, their climb, the way round, and the swing
static const uint32_t SLOW[8] = {2010000, 1370000, 1510000, 3700000, 970000, 2600000, 1900000, 6600000};
static const uint8_t STAND[8] = {0, 95, 156, 245, 150, 127, 72, 24};  // where each starts, 256ths of a turn, give or take
static const uint32_t WARM[5] = {0x000000, 0x2a200e, 0x765f2d, 0xd2b96e, 0xf6eec4};
static const uint32_t COOL[5] = {0x000000, 0x0a241c, 0x245a48, 0x68b290, 0xd2f0e0};
static const uint32_t BOTH[5] = {0x000000, 0x1c251a, 0x5c6451, 0xc4c8a8, 0xfcf8e6};  // where gold and jade lie on each other

float edgeK = 0.0f, companyK = 2.0f, apartK = 0.0f, bodyK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025], SOFT[257], BOWL[257], RIM[256], SIDE[512];
static int16_t T[FAR_ + 1], UNDER[FAR_ + 1];  // for the glass being drawn: its light by how far out an LED is, and how much of what lies under it still shows
static uint8_t TONE[1024];
static int32_t PART[1024];
static uint32_t LW[256], LC[256], LB[256];
static uint32_t* L = nullptr;  // the light on each LED in the upper half, and how much of it is gold in the lower
static uint32_t slow[8];
static int32_t k_[4], want[4], run, acc;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// the sine and cosine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t sl(int32_t i) { return (int32_t)(slow[i] >> 16); }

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
  for (int32_t i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16, BOWL[i] = i < 48 ? 0 : ((i - 48) * (i - 48) * 388) >> 16;
  for (int32_t i = 0, v = 16777216; i < 256; i++) RIM[i] = v >> 16, v = v / 1024 * 970;
  for (int32_t i = 0; i < 1024; i++) TONE[i] = imin(255, (i * 4 * 315) / (i * 4 + 135)), PART[i] = 262144 / (i * 4 + 2);
  dye(WARM, LW);
  dye(COOL, LC);
  dye(BOTH, LB);
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  for (int32_t i = 0; i < 8; i++) slow[i] += SLOW[i];
  if (run < ROUND) run += 24;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &edgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &companyK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &apartK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &bodyK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(edgeK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(companyK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(apartK * 256.0f + 0.5f), 0, 256) * 256;
  want[3] = clip(PFMath::ifloor(bodyK * 256.0f + 0.5f), -256, 256) * 256;
  if (!L) return;
  if (fresh) {
    fresh = false;
    run = ROUND, acc = 0;
    for (int32_t i = 0; i < 8; i++) slow[i] = ((uint32_t)STAND[i] << 24) + (esp_random() >> 7);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) run = 0;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (; acc >= TICK; acc -= TICK) step();
}

// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}

// The steps of a line on which u, going du a step, is within most of 0, and one to either side. What is left out would have been dark.
static inline void within(int32_t u, int32_t du, int32_t most, float per, int32_t& from, int32_t& to) {
  if (du < 1024 && du > -1024) {
    if (u > most + 131072 || u < -most - 131072) to = -1;
    return;
  }
  const int32_t a = (int32_t)((float)(-most - u) * per), b = (int32_t)((float)(most - u) * per);
  from = imax(from, imin(a, b) - 2), to = imin(to, imax(a, b) + 2);
}

// An LED's share of a glass is laid on what is there already. A solid one hides what lies under it.
static inline void lay(uint32_t* p, int32_t z, int32_t l, uint32_t half, bool solid) {
  const uint32_t w = (uint32_t)((T[z] * SIDE[(l >> 13) + 256]) >> 8) * half;
  if (!solid) {
    *p += w;
    return;
  }
  const uint32_t o = *p, m = UNDER[z];
  *p = ((((o >> 16) * m) >> 8) << 16) + (((o & 65535) * m) >> 8) + w;
}

// One glass, or what K1 has cut it to: its middle and half width, Q8 LED, which way it is turned, which way its lit side looks, and where its light ends.
static void disc(int32_t x, int32_t y, int32_t r, int32_t turn, int32_t ca, int32_t sa, int32_t square, int32_t leaf, int32_t tall, int32_t reach, int32_t end, bool warm, bool solid) {
  const int32_t x0 = clip((x - reach + 255) >> 8, 0, FRAME_W), x1 = clip((x + reach) >> 8, -1, FRAME_W - 1), high = reach * 256 / tall, y0 = clip((y - high + 255) >> 8, 0, FRAME_H), y1 = clip((y + high) >> 8, -1, FRAME_H - 1);
  const int32_t per = 16777216 / r, dl = (ca * per) >> 10, dx = x0 * 256 - x;
  const uint32_t half = warm ? 65537 : 65536;
  const bool round = !square && !leaf;
  // an oval needs only the square of the distance, which goes from one LED to the next by two adds
  const int32_t over = 268435456 / ((r * r) >> 8);
  const int32_t ct = cos16(turn), st = sin16(turn), bow = leaf * 3, du = (ct * per) >> 10, dv = (-st * per) >> 10;
  if (x0 > x1) return;
  // how far out along and across it the light can reach, where it is not round
  const int32_t far = root((uint32_t)(end + 1) << 12) + 2, along = far << 10, across = (((root((uint32_t)(bow * bow) + ((uint32_t)(end + 1) << 14)) - bow) >> 1) + 3) << 10;
  // the middle of a glass is dark, and is stepped over in one go
  int32_t none = 0;
  while (!solid && none < end && !T[none]) none++;
  const int32_t core = (none - 1) * ((r * r) >> 8) - 512;
  const float pu = 1.0f / (float)(du ? du : 1), pv = 1.0f / (float)(dv ? dv : 1);
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t dy = ((j * 256 - y) * tall) >> 8;
    int32_t l = (((dx * ca + dy * sa) >> 14) * per) >> 4, i = x0;
    uint32_t* p = L + j * FRAME_W + x0;
    if (round) {
      int32_t D = dx * dx + dy * dy, e = dx * 512 + 65536;
      for (; i <= x1 && ((D >> 8) * over) >> 20 >= end; i++) p++, D += e, e += 131072, l += dl;
      int32_t hole = core - dy * dy;
      for (; i <= x1; i++, p++, D += e, e += 131072, l += dl) {
        const int32_t z = ((D >> 8) * over) >> 20;
        if (z >= end) break;
        if (z < none && hole > 0) {
          const int32_t n = (root(hole) - (e - 65536) / 512) / 256 - 1;
          hole = 0;
          if (n > 0) i += n, p += n, D += n * e + n * (n - 1) * 65536, e += n * 131072, l += n * dl;
        }
        lay(p, z, l, half, solid);
      }
      continue;
    }
    int32_t u = (((dx * ct + dy * st) >> 14) * per) >> 4, v = (((dy * ct - dx * st) >> 14) * per) >> 4;
    int32_t from = 0, to = x1 - x0;
    within(u, du, along, pu, from, to);
    within(v, dv, across, pv, from, to);
    if (from > to) continue;
    p += from, u += du * from, v += dv * from, l += dl * from;
    // K1 is on one side or the other, so a line is a pane's or a leaf's
    if (square) {
      for (int32_t n = to - from; n >= 0; n--, p++, u += du, v += dv, l += dl) {
        const int32_t a = u >> 10, q = v < 0 ? -v >> 10 : v >> 10, A = a * a, B = q * q, z = (A + B - ((square * (A < B ? A : B)) >> 8)) >> 12;
        if (z < end) lay(p, z, l, half, solid);
      }
    } else {
      for (int32_t n = to - from; n >= 0; n--, p++, u += du, v += dv, l += dl) {
        const int32_t a = u >> 10, q = v < 0 ? -v >> 10 : v >> 10, z = (a * a + q * (q + bow)) >> 12;
        if (z < end) lay(p, z, l, half, solid);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!L) {
    PFCanvas::present();
    return;
  }
  const int32_t k1 = k_[0] >> 8, k2 = k_[1] >> 8, k3 = k_[2] >> 8, k4 = k_[3] >> 8;
  const int32_t at = imin(3, k2 >> 8), some = mix(MANY[at], MANY[at + 1], k2 - at * 256);
  const int32_t square = SOFT[clip(-k1, 0, 256)], leaf = SOFT[clip(k1, 0, 256)], chain = SOFT[clip(k3, 0, 256)];
  const int32_t fill = SOFT[clip(((k4 - 16) * 274) >> 8, 0, 256)], hair = SOFT[clip(-k4, 0, 256)];
  const int32_t many = imin(MOST * 256, some + ((some * chain) >> 8));
  // how the light falls off from the lit side round to the other
  for (int32_t i = 0; i < 512; i++) {
    const int32_t j = clip(i - 128, 0, 256), v = (j * (90 + ((j * 166) >> 8))) >> 8;
    SIDE[i] = mix(mix(80 + ((v * 176) >> 8), 14 + ((v * 242) >> 8), fill), 60 + ((v * 196) >> 8), hair);
  }
  memset(L, 0, FRAME_W * FRAME_H * sizeof(uint32_t));
  // the more there are the more they lie on each other, so each holds less. Two are nearly all rim, so the small one rolls in the dark.
  const int32_t deep = 256 + (clip(some - 1280, 0, 768) >> 2), few = clip(1280 - some, 0, 768) >> 2;
  const int32_t body = mix(mix(mix(((46080 - few * 100) / deep), 230, fill), 150, chain), 0, hair), wall = mix(mix((92160 / deep), 150, fill), 290, hair);
  // and the more there are the more room they take
  const int32_t big = mix(BIG + (some - 1280) * 2 + ((sin16(sl(5)) * PUFF) >> 14), PANE, square), tall = mix(mix(TALL, 154, square), 256, chain), uneven = ((((big - SMALL) * 256) / many) * UNEVEN) >> 8;
  int32_t cx = 8064 + ((sin16(sl(0)) * mix(6, 0, square)) >> 6), cy = 16256 + ((sin16(sl(1)) * 20) >> 6), last = big;
  for (int32_t i = 0; i < MOST && i * 256 < many; i++) {
    int32_t here = imin(256, many - i * 256);
    // the light a tap sends round, and how much brighter the glass is while it goes
    const int32_t gone = clip((run >> 3) - i * 14, 0, 256), spin = SOFT[gone] << 8, flare = 256 + ((gone * (256 - gone)) >> 7);
    // which way it lies in the one round it; the leaves all lie one way
    const int32_t lag = mix(i * (LAG + ((sin16(sl(4)) * CURL) >> 14)), 0, leaf), over = sl(6) - lag;
    const int32_t way = over + ((sin16(over * 2) * DWELL) >> 14) + ((sin16(sl(7) - lag * 2) * ROCK) >> 14);
    int32_t r = mix(big, SMALL, ((i * 65536) / many)) + ((sin16(sl(3) - i * 21000) * uneven) >> 14);
    // it touches the wall there, so its middle is as far off as its width is less
    if (i) cx += (mix(cos16(way), 0, square) * (last - r)) >> 14, cy += (sin16(way) * (((last - r) * 256) / tall)) >> 14;
    last = r;
    int32_t x = cx, y = cy, lx = mix(-cos16(way + spin), (sin16(way) * sin16(spin)) >> 14, square), ly = mix(-sin16(way + spin), -((sin16(way) * cos16(spin)) >> 14), square);
    const int32_t turn = square ? 0 : way;
    if (chain) {
      const int32_t R = mix(5376, 3840, clip((some - 1280) >> 2, 0, 256)), span = 32768 + 2 * R, up = 53248 + ((sin16(sl(2)) * 3) >> 3) + spin;
      const int32_t yy = ((((i * 256 * span) / many) + ((((int32_t)(slow[5] >> 17)) * span) >> 15)) % span) - R;
      const int32_t bend = 2900 - ((sin16((yy >> 1) + sl(4)) * 5) >> 6), left = i & 1;
      x = mix(x, 8064 + (left ? -bend : bend), chain), y = mix(y, yy, chain);
      r = mix(r, R, chain);
      // one that leaves at the top comes back at the bottom, and is dark while it does
      here = (here * mix(256, clip(imin(yy + R, 32768 + R - yy) >> 3, 0, 256), imin(256, chain * 48))) >> 8;
      lx = mix(lx, left ? -cos16(up) : cos16(up), chain), ly = mix(ly, sin16(up), chain);
    }
    // what an LED of it holds by how far out it is, in 256ths of the square of the way to the rim
    const int32_t steep = 256 + ((leaf * 70) >> 8), rs = ((r * 256) / steep), wide = imin(330, rs >> 2), soft = (65536 / wide), thin = (100000 / (wide + 60)), lit = (here * flare) >> 8;
    int32_t end = 0;
    for (; end <= FAR_; end++) {
      const int32_t e = ((256 - end) * rs) >> 9, c = ((e + ((wide * 5) >> 3)) * soft) >> 8;
      if (c <= 0) break;
      // a bright line at the rim, a darker one just inside it, and then the glow, which is how thick glass lit from its edge looks
      const int32_t k = end < 256 ? end : 256, shade = SOFT[clip(e < 620 ? 620 - e : e - 620, 0, 512) >> 1], g = (e * thin) >> 12, edge = SOFT[c < 256 ? c : 256];
      const int32_t b = (mix(BOWL[k], 70 + ((186 * k) >> 8), fill) * (90 + ((166 * shade) >> 8))) >> 8;
      UNDER[end] = 256 - ((((fill * edge) >> 8) * here) >> 8);
      T[end] = (edge * (((((body * b) >> 8) + ((wall * RIM[clip(g, 0, 255)]) >> 8)) * lit) >> 8)) >> 8;
    }
    const int32_t far = r + (((end - 256) * r) >> 9) + 256;
    disc(x, y, r, turn, lx, ly, square, leaf, tall, far + ((square * far * 106) >> 16), end, !(i & 1), fill > 0);
  }
  const uint32_t* p = L;
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++, p++) {
      const int32_t l = (int32_t)(*p >> 16), n = (int32_t)(*p & 65535);
      if (l < 6) continue;
      const int32_t o = l < 4096 ? 0 : 2, t = TONE[o ? 1023 : l >> 2], gold = imin(256, ((n >> o) * PART[imin(1023, l >> (2 + o))]) >> 10);
      const uint32_t g = gold < 128 ? gold * 2 : gold * 2 - 256, h = 256 - g;
      const uint32_t A = gold < 128 ? LC[t] : LB[t], B = gold < 128 ? LB[t] : LW[t];
      // red and blue in one multiply, which comes to the same as mix() on each
      const uint32_t rb = ((A & 0xff00ff) * h + (B & 0xff00ff) * g) >> 8, gr = (((A >> 8) & 255) * h + ((B >> 8) & 255) * g) >> 8;
      PFCanvas::setPixel(x, y, (rb >> 16) & 255, gr, rb & 255);
    }
  PFCanvas::present();
}
}  // namespace RolledIntoOne
