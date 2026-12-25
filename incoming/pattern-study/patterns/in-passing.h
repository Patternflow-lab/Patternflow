// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: In Passing
// Author:  patternflow-lab
// Lineage: original, pattern round 707
// Twin:    incoming/pattern-study/patterns/in-passing.js (the JavaScript is the source of truth)
//
// The device's copy of In Passing, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves four knobs and
// thirty-two angles by an add each. A frame has 2 to 24 discs, six at the
// opening. A disc takes a dozen sines, five divisions and a table of 385
// places for how its light falls off from the rim, about ten multiplies a
// place. Each LED under it then takes five multiplies and two lookups, and is
// added into a 32 KB buffer from PSRAM. The shell at the left end of Order is
// the heaviest setting, since there up to fifteen discs lie over each other.
// An LED on the panel takes two lookups for its brightness and five multiplies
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

namespace InPassing {
const char* NAME = "In Passing";
const char* const KNOB_LABELS[4] = {"Edge", "Company", "Order", "Depth"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t MOST = 24;  // discs
constexpr int32_t ROUND = 4672;  // where the light a tap sends round has come to rest on the last disc
constexpr int32_t FAR_ = 384;  // the light of a disc is known out to here, 256 is its rim
static const int16_t MANY[5] = {512, 1000, 1536, 2700, 3840};  // how many, at the five whole settings of K2, Q8
static const int16_t SIZE[5] = {272, 264, 256, 200, 140};  // and how large they are then, Q8
static const uint8_t WIDE[24] = {42, 36, 26, 28, 16, 20, 30, 12, 34, 19, 24, 14, 30, 18, 22, 13, 27, 20, 16, 31, 23, 14, 26, 19};  // half widths, LEDs
static const int16_t BLUR[24] = {290, 290, 280, 500, 280, 350, 300, 300, 600, 300, 300, 400, 330, 300, 500, 280, 330, 400, 300, 500, 330, 300, 400, 330};  // how soft each edge is, Q8 LED
static const int16_t LIT[24] = {320, 310, 280, 260, 270, 270, 230, 256, 200, 240, 256, 220, 230, 256, 200, 256, 230, 220, 256, 190, 240, 256, 220, 240};  // how strong each is, Q8
static const uint8_t REACH[24] = {10, 44, 52, 58, 50, 56, 47, 60, 54, 42, 57, 49, 61, 45, 53, 59, 48, 55, 43, 60, 51, 46, 58, 50};  // how far along the line it goes to either side of the middle, LEDs
static const int32_t GO[8] = {800000, 2600000, -3300000, 2000000, 3900000, -2300000, 2800000, -3700000};  // how fast it goes up and down, 2^32ths of a turn a tick
// and the slow angles: the stem's drift to the side and up, the swing of the light, the lean of the line, the turn of the petals, the climb of the columns, and how far the shell curls and which way it lies
static const uint32_t SLOW[8] = {2010000, 2470000, 2230000, 1510000, 970000, 2600000, 2190000, 3170000};
static const uint8_t PLACE[24] = {150, 47, 122, 105, 153, 177, 40, 213, 17, 103, 193, 30, 142, 231, 80, 169, 11, 118, 206, 52, 143, 252, 92, 181};  // where each is when it starts, 256ths of a turn, give or take
static const uint8_t STAND[8] = {0, 95, 156, 245, 166, 127, 252, 87};
static const uint32_t WARM[5] = {0x000000, 0x281e0f, 0x745a32, 0xd0b474, 0xf6ecc6};
static const uint32_t COOL[5] = {0x000000, 0x0a241c, 0x245a48, 0x68b290, 0xd2f0e0};
static const uint32_t BOTH[5] = {0x000000, 0x1a261a, 0x586450, 0xbec6a4, 0xfaf8e4};  // where gold and jade lie on each other

float edgeK = 0.0f, companyK = 2.0f, orderK = 0.0f, depthK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025], SOFT[257], BOWL[257], RIM[256], T[FAR_ + 1], SIDE[512];
static uint8_t TONE[1024];
static int32_t PART[1024];
static uint32_t LW[256], LC[256], LB[256];
static uint32_t* L = nullptr;  // the light on each LED in the upper half, and how much of it is gold in the lower
static uint32_t ph[MOST], slow[8];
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
static inline int32_t turned(int32_t a) { return ((a & 65535) ^ 32768) - 32768; }  // the short way round, half a turn either way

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
  for (int32_t i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16, BOWL[i] = (i * i) >> 8;
  for (int32_t i = 0, v = 16777216; i < 256; i++) RIM[i] = v >> 16, v = v / 1024 * 970;
  for (int32_t i = 0; i < 1024; i++) TONE[i] = imin(255, (i * 4 * 315) / (i * 4 + 135)), PART[i] = 262144 / (i * 4 + 2);
  dye(WARM, LW);
  dye(COOL, LC);
  dye(BOTH, LB);
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  for (int32_t i = 0; i < MOST; i++) ph[i] += (uint32_t)GO[i & 7];
  for (int32_t i = 0; i < 8; i++) slow[i] += SLOW[i];
  if (run < ROUND) run += 24;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &edgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &companyK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &orderK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(edgeK * 256.0f + 0.5f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(companyK * 256.0f + 0.5f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(orderK * 256.0f + 0.5f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(depthK * 256.0f + 0.5f), -256, 256) * 256;
  if (!L) return;
  if (fresh) {
    fresh = false;
    run = ROUND, acc = 0;
    for (int32_t i = 0; i < MOST; i++) ph[i] = ((uint32_t)PLACE[i] << 24) + (esp_random() >> 7);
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

// One disc, or what K1 has cut it to: its middle and half width, Q8 LED, which way it is turned, which way its lit side looks, and where its light ends.
static void disc(int32_t x, int32_t y, int32_t r, int32_t turn, int32_t ca, int32_t sa, int32_t square, int32_t leaf, int32_t reach, int32_t end, bool warm) {
  const int32_t x0 = clip((x - reach + 255) >> 8, 0, FRAME_W), x1 = clip((x + reach) >> 8, -1, FRAME_W - 1), y0 = clip((y - reach + 255) >> 8, 0, FRAME_H), y1 = clip((y + reach) >> 8, -1, FRAME_H - 1);
  const int32_t per = 16777216 / r, dl = (ca * per) >> 10, dx = x0 * 256 - x;
  const uint32_t half = warm ? 65537 : 65536;
  const bool round = !square && !leaf;
  // a disc needs only the square of the distance, which goes from one LED to the next by two adds
  const int32_t over = 268435456 / ((r * r) >> 8);
  const int32_t ct = cos16(turn), st = sin16(turn), bow = leaf * 3, du = (ct * per) >> 10, dv = (-st * per) >> 10;
  if (x0 > x1) return;
  // how far out along and across it the light can reach, where it is not round
  const int32_t far = root((uint32_t)(end + 1) << 12) + 2, along = far << 10, across = (((root((uint32_t)(bow * bow) + ((uint32_t)(end + 1) << 14)) - bow) >> 1) + 3) << 10;
  const float pu = 1.0f / (float)(du ? du : 1), pv = 1.0f / (float)(dv ? dv : 1);
  for (int32_t j = y0; j <= y1; j++) {
    const int32_t dy = j * 256 - y;
    int32_t l = (((dx * ca + dy * sa) >> 14) * per) >> 4, i = x0;
    uint32_t* p = L + j * FRAME_W + x0;
    if (round) {
      int32_t D = dx * dx + dy * dy, e = dx * 512 + 65536;
      for (; i <= x1 && ((D >> 8) * over) >> 20 >= end; i++) p++, D += e, e += 131072, l += dl;
      for (; i <= x1; i++, p++, D += e, e += 131072, l += dl) {
        const int32_t z = ((D >> 8) * over) >> 20;
        if (z >= end) break;
        *p += (uint32_t)((T[z] * SIDE[(l >> 13) + 256]) >> 8) * half;
      }
      continue;
    }
    int32_t u = (((dx * ct + dy * st) >> 14) * per) >> 4, v = (((dy * ct - dx * st) >> 14) * per) >> 4;
    int32_t from = 0, to = x1 - x0;
    within(u, du, along, pu, from, to);
    within(v, dv, across, pv, from, to);
    if (from > to) continue;
    i += from, p += from, u += du * from, v += dv * from, l += dl * from;
    // K1 is on one side or the other, so a line is a pane's or a petal's
    if (square) {
      for (int32_t n = to - from; n >= 0; n--, p++, u += du, v += dv, l += dl) {
        const int32_t a = u >> 10, q = v < 0 ? -v >> 10 : v >> 10, A = a * a, B = q * q, z = (A + B - ((square * (A < B ? A : B)) >> 8)) >> 12;
        if (z < end) *p += (uint32_t)((T[z] * SIDE[(l >> 13) + 256]) >> 8) * half;
      }
    } else {
      for (int32_t n = to - from; n >= 0; n--, p++, u += du, v += dv, l += dl) {
        const int32_t a = u >> 10, q = v < 0 ? -v >> 10 : v >> 10, z = (a * a + q * (q + bow)) >> 12;
        if (z < end) *p += (uint32_t)((T[z] * SIDE[(l >> 13) + 256]) >> 8) * half;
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
  const int32_t at = imin(3, k2 >> 8), f = k2 - at * 256, some = mix(MANY[at], MANY[at + 1], f), size = mix(SIZE[at], SIZE[at + 1], f);
  const int32_t square = SOFT[clip(-k1, 0, 256)], leaf = SOFT[clip(k1, 0, 256)], nest = SOFT[clip(-k3, 0, 256)], chain = SOFT[clip(k3, 0, 256)];
  // full glasses inside each other would all run to one colour, so in the shell they fill only by a quarter
  const int32_t full = SOFT[clip(k4, 0, 256)], fill = mix(full, full >> 2, nest), hair = SOFT[clip(-k4, 0, 256)];
  const int32_t heads = imin(MOST * 256, some + ((some * chain) >> 8) + (((some < 1480 ? some >> 1 : 740 - (((some - 1480) * 196) >> 8)) * nest) >> 8)), many = mix(heads, imin(heads, 3072), leaf);
  // how the light falls off from the lit side round to the other
  for (int32_t i = 0; i < 512; i++) {
    const int32_t j = clip(i - 128, 0, 256), v = (j * (90 + ((j * 166) >> 8))) >> 8;
    SIDE[i] = mix(mix(mix(3 + ((v * 253) >> 8), 90 + ((v * 166) >> 8), square > leaf ? square : leaf), 70 + ((j * 186) >> 8), fill), 40 + ((v * 216) >> 8), hair);
  }
  memset(L, 0, FRAME_W * FRAME_H * sizeof(uint32_t));
  // one inside the next they all lie on each other, so there each holds less
  const int32_t deep = 256 + ((nest * (clip((many - 2220) >> 2, 0, 512) + fill * 2)) >> 8);
  const int32_t body = mix(mix(mix((61440 / deep), (36864 / deep), fill), 150, chain), 0, hair), wall = mix(mix(360, 160, fill), 235, hair);
  // all of them hang on one line, which stands upright for a while, leans over and comes back
  const int32_t lean = sin16(sl(3)), lie = (((((lean * lean) >> 14) * lean) >> 14) * 6500) >> 14, axis = 49152 + lie, ax = cos16(axis), ay = sin16(axis);
  // many of them hang on three lines side by side, evenly, and only bob
  const int32_t crowd = SOFT[clip((some - 1536) >> 3, 0, 256)];
  for (int32_t i = 0; i < MOST && i * 256 < many; i++) {
    int32_t here = (imin(256, many - i * 256) * mix(LIT[i], 256, nest > chain ? nest : chain)) >> 8;
    const int32_t th = (int32_t)(ph[i] >> 16), spin = run < ROUND ? SOFT[clip((run >> 3) - i * 14, 0, 256)] << 8 : 0;
    int32_t r = WIDE[i] * size + ((WIDE[i] * sin16((th * 2 + i * 9000) & 65535)) >> 9), blur = BLUR[i], turn = square ? axis : sl(4);
    const int32_t lane = i % 3 == 2 ? -1 : i % 3, row = (i / 3);
    const int32_t slot = (row & 1 ? -(row + 1) >> 1 : row >> 1) * 6912 + (lane ? 3456 : 0), by = lane * crowd * 21;
    const int32_t go = mix((sin16(th) * REACH[i]) >> 6, slot + ((sin16(th) * 13) >> 6), crowd);
    r = mix(r, 3500 + WIDE[i] * 40, crowd);
    int32_t x = 8064 + ((ax * go - ay * by) >> 14), y = 16256 + ((sin16(sl(1)) * 8) >> 6) + ((ay * go + ax * by) >> 14);
    if (leaf) {
      // the leaves stand round one stem, and close up into one bud where they hang inside each other
      turn += (turned(((i * 16777216) / imax(many, 256))) * (256 - nest)) >> 8;
      turn += ((sin16(th) * leaf) >> 8) >> 3;
      r = mix(r, (i & 1 ? 6300 : 8000) + ((sin16((th + 9000) & 65535) * 3) >> 6), leaf);
      x = mix(x, 8064 + ((sin16(sl(0)) * 6) >> 6) + ((cos16(turn) * r) >> 14), leaf), y = mix(y, 16256 + ((sin16(sl(1)) * 12) >> 6) + ((sin16(turn) * r) >> 14), leaf);
    }
    // which way its lit side looks; where a knob is half way it is the mean of two ways, and shorter
    const int32_t a = axis + ((i & 1) << 15) + ((sin16(sl(2)) * 1500) >> 14) + spin;
    int32_t lx = cos16(a), ly = sin16(a);
    if (nest) {
      const int32_t u = ((i * 65536) / many), rr = mix(13824, 1280, u), way = sl(7) + ((u * (sin16(sl(6)) + 4096)) >> 8), o = ((13824 - rr) * 210) >> 8;
      x = mix(x, 8064 + ((sin16(sl(0)) * 5) >> 6) + ((mix(cos16(way), cos16(sl(4)), leaf) * o) >> 14), nest);
      y = mix(y, 16256 + ((sin16(sl(1)) * 14) >> 6) + ((((mix(sin16(way), sin16(sl(4)), leaf) * o) >> 14) * 5) >> 2), nest);
      r = mix(r, rr, nest), blur = mix(blur, 330, nest);
      lx = mix(lx, -mix(cos16(way + spin), cos16(sl(4) + spin), leaf), nest), ly = mix(ly, -mix(sin16(way + spin), sin16(sl(4) + spin), leaf), nest);
    }
    if (chain) {
      const int32_t R = mix(5376, 3840, clip((some - 1280) >> 3, 0, 256)), span = 32768 + 2 * R, up = 53248 + ((sin16(sl(2)) * 3) >> 3) + spin;
      const int32_t yy = ((((i * 256 * span) / many) + ((((int32_t)(slow[5] >> 17)) * span) >> 15)) % span) - R;
      x = mix(x, 8064 + (i & 1 ? -2900 : 2900) + (((sin16(((yy >> 1) + sl(4)) & 65535) * 5) >> 6) * (i & 1 ? -1 : 1)), chain), y = mix(y, yy, chain);
      r = mix(r, R, chain), blur = mix(blur, 330, chain);
      // one that leaves at the top comes back at the bottom, and is dark while it does
      here = (here * mix(256, clip(imin(yy + R, 32768 + R - yy) >> 3, 0, 256), imin(256, chain * 8))) >> 8;
      lx = mix(lx, i & 1 ? -cos16(up) : cos16(up), chain), ly = mix(ly, sin16(up), chain);
    }
    if (square) r -= (r * square * 30) >> 16;
    // what an LED of it holds by how far out it is, in 256ths of the square of the way to the rim
    const int32_t steep = 256 + ((leaf * 70) >> 8), rs = ((r * 256) / steep), wide = imin(blur, rs >> 2), soft = (65536 / wide), thin = (100000 / (wide + 60));
    int32_t end = 0;
    for (; end <= FAR_; end++) {
      const int32_t e = ((256 - end) * rs) >> 9, c = ((e + ((wide * 5) >> 3)) * soft) >> 8;
      if (c <= 0) break;
      // a bright line at the rim, a darker one just inside it, and then the glow, which is how thick glass lit from its edge looks
      const int32_t k = end < 256 ? end : 256, in_ = SOFT[clip(e < 620 ? 620 - e : e - 620, 0, 512) >> 1], g = (e * thin) >> 12;
      const int32_t b = (mix(BOWL[k], 70 + ((186 * k) >> 8), fill) * (90 + ((166 * in_) >> 8))) >> 8;
      T[end] = (SOFT[c < 256 ? c : 256] * ((((body * b) >> 8) + ((wall * RIM[clip(g, 0, 255)]) >> 8)) * here >> 8)) >> 8;
    }
    const int32_t far = r + (((end - 256) * r) >> 9) + 256;
    disc(x, y, r, turn, lx, ly, square, leaf, far + ((square * far * 106) >> 16), end, !(i & 1));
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
}  // namespace InPassing
