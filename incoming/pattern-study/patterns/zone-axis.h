// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Zone Axis
// Author:  patternflow-lab
// Lineage: original, pattern round 753; the rock salt lattice (W. H. and W. L. Bragg, 1913, from memory) looked at down its zone axes, the directions its planes share, an LED as bright as the atoms that stand behind it
// Twin:    incoming/pattern-study/patterns/zone-axis.js (the JavaScript is the source of truth)
//
// The device's copy of Zone Axis, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The lattice is walked a row at a time, in four slabs of depth, and only
// as far along each row as the panel can see at that depth, so an atom off the
// panel is seldom asked about. Each
// one that is on it is two multiplies for the lens, two for the twist, a look
// at how far its lamp is, and four LEDs. Every LED fades once and is looked up
// twice.
//
// Only the knobs are floats, and libm is never called. The light that stays is
// twelve bits an LED for each kind of atom, 24 KB. The colours take 2 KB,
// the sines 2 KB and the lamps under 1 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ZoneAxis {
const char* NAME = "Zone Axis";
const char* const KNOB_LABELS[4] = {"Lens", "Layers", "Twist", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, GAP = 9, LEG = 10200, REST = 4200;  // LEDs from atom to atom, ms from one direction to the next, and how much of that it rests
constexpr uint8_t LIGHT[5][24] = {  // two atoms, one after the other. Each from the first glow up to where the most of them stand
  {44, 38, 34, 150, 128, 112, 236, 220, 200, 255, 255, 250, 70, 0, 6, 224, 14, 24, 255, 100, 70, 255, 236, 215},
  {30, 46, 0, 120, 190, 0, 215, 250, 70, 252, 255, 230, 34, 0, 90, 110, 20, 240, 190, 130, 255, 252, 245, 255},
  {70, 28, 0, 220, 110, 0, 255, 205, 70, 255, 252, 230, 20, 4, 90, 60, 40, 240, 140, 150, 255, 250, 250, 255},
  {70, 8, 30, 230, 50, 20, 255, 170, 60, 255, 250, 225, 0, 22, 90, 0, 90, 230, 60, 190, 255, 235, 255, 255},
  {0, 40, 44, 0, 150, 140, 90, 240, 210, 240, 255, 250, 80, 0, 50, 220, 10, 120, 255, 120, 180, 255, 240, 246},
};
constexpr int32_t WAY[6][3] = {  // the directions it stops at, along an edge or straight across a face, round and round or back again. They are the ones the atoms stand closest behind one another in, and two it goes between share a face, so on the way over the planes stay edge on. Down an edge the atoms take turns, across a face every row is one kind
  {0, 0, 16384}, {0, 11585, 11585}, {0, 16384, 0}, {11585, 11585, 0}, {16384, 0, 0}, {11585, 0, 11585},
};
constexpr int32_t DIM[5] = {422, 318, 262, 226, 201};  // the more layers, the less light in an atom
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float lensK = 0.0f, layersK = 2.0f, twistK = 0.0f, lightK = 0.06f;  // where the Lab opens them

static uint8_t hi[2][N_], lo[N_];  // twelve bits for each kind: eight of its own and four in a byte they share
static uint32_t tint[2][256];
static int16_t sin_[1024];
static int32_t near_[2][130];
static int16_t fall[320];
static int32_t k_[4];
static uint32_t ms = 0, seed = 1;
static int32_t acc = 0, gone = 33, at = 6900, lit = -1, from = 0, to = 0, hush = 9999, a_ = 0, b_ = 1, lean = 1, face = 0;
static bool first = true;

struct V3 { int32_t v[3]; };
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 30; b; b >>= 2) {
    if (v >= r + b) v -= r + b, r = (r >> 1) + b;
    else r >>= 1;
  }
  return r;
}
static inline int32_t ease(int32_t v) { return (((v * v) >> 14) * (49152 - 2 * v)) >> 14; }  // 16384 is one
static inline int32_t turn(uint32_t rate) { return (int32_t)((ms * rate) >> 8); }  // 65536 is a turn. It comes round without a seam
static int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023, v = sin_[i]; return v + (((sin_[(i + 1) & 1023] - v) * (a & 63)) >> 6); }
static int32_t shine(int32_t a, int32_t thin) { const int32_t c = (sine(a) + 16384) >> 7; return 100 - ((thin * 80) >> 8) + ((((c * c) >> 8) * (200 + thin)) >> 8); }
static V3 unit(V3 a) {
  int32_t l = root(a.v[0] * a.v[0] + a.v[1] * a.v[1] + a.v[2] * a.v[2]);
  if (!l) l = 1;
  for (int i = 0; i < 3; i++) a.v[i] = a.v[i] * 16384 / l;
  return a;
}
static V3 cross(const V3& a, const V3& b) { return {{(a.v[1] * b.v[2] - a.v[2] * b.v[1]) >> 14, (a.v[2] * b.v[0] - a.v[0] * b.v[2]) >> 14, (a.v[0] * b.v[1] - a.v[1] * b.v[0]) >> 14}}; }
static int32_t next(uint32_t n) { seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5; return (int32_t)((seed >> 8) % n); }

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 0; i < 320; i++) { const int32_t q = 307200 / (1200 + i * 64); fall[i] = (int16_t)(most_(0, (((q * q) >> 8) * 600 >> 8) - 6)); }  // an LED away or a hundred, how much of a lamp is left
  memset(hi, 0, sizeof hi), memset(lo, 0, sizeof lo);
  acc = 0, gone = 33, at = 6900, lit = -1, from = to = 0, hush = 9999, lean = 1, face = 0, first = true;
  seed = esp_random();
  if (!seed) seed = 1;
  ms = (uint32_t)next(1000000), a_ = next(6), b_ = (a_ + 1) % 6;
}

static int32_t wound() { return hush < 450 ? from + (((to - from) * ease(hush * 16384 / 450)) >> 14) : hush < 4400 ? to - ((to * ease((hush - 450) * 16384 / 3950)) >> 14) : 0; }  // what a tap has left in it
void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&lensK, &layersK, &twistK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 || i == 2 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000;
  acc -= d * 1000, ms += (uint32_t)d, gone = least(100, gone + d), at += d;
  if (at >= LEG) {  // on round the six, and one time in four back the way it came
    const int32_t was = a_, on = (b_ - was + 6) % 6;
    at -= LEG, a_ = b_, b_ = next(4) ? (a_ + on) % 6 : was, lean = -lean;
    face = (face + (b_ == was ? 32768 : a_ & 1 ? 0 : on == 1 ? 16384 : 49152)) & 65535;  // the axis it turns about is another one now, and the picture must not jump
  }
  if (input.btnPressed[0] && hush > 600) from = wound(), to = (21000 - k_[1] * 8) * (to > 0 ? -1 : 1), hush = 0;
  else hush = least(9999, hush + d);
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  int32_t ink[24];
  for (int32_t i = 0; i < 24; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t n = 0; n < 2; n++) {
    int32_t e = 65536;
    for (int32_t i = 0; i < 256; i++, e -= (e * 4 + 128) >> 8) {  // the first few atoms tell the most
      const int32_t q = least(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
      uint32_t c = 0;
      for (int32_t z = 2; z >= 0; z--) c = (c << 10) | (uint32_t)(((j ? ink[n * 12 + j * 3 - 3 + z] : 0) * (256 - g) + ink[n * 12 + j * 3 + z] * g) >> 8);
      tint[n][i] = c;
    }
  }
}

static inline void add(uint8_t* own, uint8_t* both, int32_t side, int32_t v) {
  const int32_t q = least(4095, ((*own << 4) | ((*both >> side) & 15)) + v);
  *own = (uint8_t)(q >> 4), *both = (uint8_t)((*both & (240 >> side)) | ((q & 15) << side));
}
static inline void span(int32_t v, int32_t b, int32_t most, int32_t& lo_, int32_t& hi_) {  // the atoms of a row that lie within most of the middle
  if (size(b) < 64) { if (size(v) > most) hi_ = lo_ - 1; return; }
  const int32_t p = (-most - v) / b, q = (most - v) / b;
  lo_ = most_(lo_, least(p, q)), hi_ = least(hi_, most_(p, q));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit) lit = k_[3], light();
  // Where it is looked at from: down one direction, then over to the next, and always a little off, going round it
  const int32_t t = clip((at - (REST >> 1)) * 16384 / (LEG - REST), 0, 16384), e = ease(t);
  const V3 one = {{WAY[a_][0], WAY[a_][1], WAY[a_][2]}}, two = {{WAY[b_][0], WAY[b_][1], WAY[b_][2]}};
  V3 d, X;
  int32_t far = 0;
  for (int i = 0; i < 3; i++) d.v[i] = one.v[i] + (((two.v[i] - one.v[i]) * e) >> 14), far += ((two.v[i] - one.v[i]) * (two.v[i] - one.v[i])) >> 6;
  d = unit(d);
  const V3 u = unit(cross(one, two)), v = cross(d, u);  // u is what it turns about. An atom then moves along its row and never across it
  const int32_t roll = turn(107) + face, c = sine(roll + 16384), n = sine(roll), off = turn(730), ox = (sine(off + 16384) * 470) >> 14, oy = (sine(off) * 860) >> 14;
  for (int i = 0; i < 3; i++) X.v[i] = (u.v[i] * c + v.v[i] * n) >> 14, d.v[i] += (X.v[i] * ox + ((v.v[i] * c - u.v[i] * n) >> 14) * oy) >> 14;
  d = unit(d);
  const int32_t w = (X.v[0] * d.v[0] + X.v[1] * d.v[1] + X.v[2] * d.v[2]) >> 14;
  for (int i = 0; i < 3; i++) X.v[i] -= (d.v[i] * w) >> 14;
  X = unit(X);
  const V3 Y = cross(d, X);
  // The sum of it: a point goes to itself times one less so much a layer, and that much is one number for near and one for round
  const int32_t deep = 10240 + k_[1] * 23, soft = least(6144, deep >> 2);  // 256 is an LED
  const int32_t thin = (t * (16384 - t)) >> 18;  // how far it is between one direction and the next, 256 halfway
  const int32_t k = k_[0], z_ = size(k_[2]), lens = k < 0 ? (4614 * (256 + k)) >> 8 : 4614 + ((10905 * k * k) >> 16), near = least(393216000 / deep, ((lens + ((lens * most_(0, 512 - k_[1])) >> 10)) * (320 - thin)) >> 8);  // it draws near where it stops and stands off on the way, and however deep it is the back of it stays more than half as big as the middle
  const int32_t curl = (ease(least(16384, least(at, LEG - at) * 16384 / 2700)) * lean * (500 - thin)) >> 10;  // the rows are straight where it stops, and lean one way as it comes and the other as it goes
  const int32_t round = clip(((((k_[2] * (108 + ((148 * z_) >> 8))) >> 8) * 20972) >> 8) + wound() + curl, -45000, 45000);
  // How long the light stays: longer when it turns fast, so that it smears and does not flicker
  const int32_t fast = ((root(far) * ((t * (16384 - t)) >> 14)) >> 14) * 8, stay = clip(166 + ((fast * (90 + (k_[1] >> 4))) >> 12) + (hush < 3000 ? 30 + (k_[1] >> 5) : 0), 166, 241), lose = clip((256 - stay) * gone / 33, 8, 200), keep = 256 - lose;
  gone = 0;
  const int32_t m = least(3, k_[1] >> 8), dim = (((DIM[m] * (256 - (k_[1] - m * 256)) + DIM[m + 1] * (k_[1] - m * 256)) >> 8) * lose) >> 8;
  const int32_t sheet = turn(1600);
  for (int32_t i = 0; i < 130; i++) {  // by depth, nothing at either face. A sheet of light goes through it, away for one kind and nearer for the other, and while it turns there is little but the sheet, so the rows stay clear of one another
    const int32_t a = clip((128 - size(i - 64) * 2) * deep * 2 / soft, 0, 256);
    near_[0][i] = (((shine((i << 9) + sheet, thin) * a) >> 8) * dim * 12) >> 8, near_[1][i] = (((shine((i << 9) + 20000 - sheet, thin) * a) >> 8) * dim * 12) >> 8;
  }
  for (int32_t i = 0; i < N_; i++) {
    const int32_t l = lo[i], a = (((hi[0][i] << 4) | (l & 15)) * keep) >> 8, b = (((hi[1][i] << 4) | (l >> 4)) * keep) >> 8;
    hi[0][i] = (uint8_t)(a >> 4), hi[1][i] = (uint8_t)(b >> 4), lo[i] = (uint8_t)((a & 15) | ((b & 15) << 4));
  }
  // Two lamps, one that only the one kind answers to and one for the other
  const int32_t l1 = turn(1310), l2 = turn(947);
  const int32_t lampx[2] = {8192 + ((sine(l1) * 7000) >> 14), 8192 - ((sine(l1 + 5000) * 7000) >> 14)}, lampy[2] = {16384 + ((sine(l2) * 13000) >> 14), 16384 - ((sine(l2 + 7000) * 13000) >> 14)};
  // Every atom the panel can see, a quarter of the depth at a time, because it sees more of the back than of the front
  const int32_t sort = 4194304 / deep, half = (deep >> 2) + 2;
  for (int32_t part = -2; part < 2; part++) {
    const int32_t at_[3] = {(deep * part) >> 1, ((deep * part >> 1) + (deep * (part + 1) >> 1)) >> 1, (deep * (part + 1)) >> 1}, low = at_[0], mid = at_[1], high = at_[2];
    int32_t wide = 0, tall = 0, c = 0, reach[3], from_[3], to_[3];  // how much of it the panel can see there
    for (int i = 0; i < 3; i++) {
      const int32_t p = size(4096 - ((at_[i] * near) >> 18)), r = size((at_[i] * round) >> 18), q = most_(1, (p * p + r * r) >> 12);
      wide = most_(wide, (8704 * p + 16896 * r) / q), tall = most_(tall, (16896 * p + 8704 * r) / q);
    }
    wide += wide >> 4, tall += tall >> 4;
    for (int i = 0; i < 3; i++) {
      const int32_t o = (d.v[i] * mid) >> 14;
      reach[i] = (size(X.v[i]) * wide + size(Y.v[i]) * tall + size(d.v[i]) * half) >> 14;
      from_[i] = (o - reach[i]) / (GAP * 256), to_[i] = (o + reach[i]) / (GAP * 256);
      if (reach[i] > reach[c]) c = i;  // rows run along whichever edge the most of them lie on, so there are fewest of them
    }
    const int32_t a = (c + 1) % 3, b = (c + 2) % 3, xm = X.v[c] * GAP, ym = Y.v[c] * GAP, zm = d.v[c] * GAP;
    for (int32_t i = from_[a]; i <= to_[a]; i++) for (int32_t j = from_[b]; j <= to_[b]; j++) {
      const int32_t x0 = (i * X.v[a] + j * X.v[b]) * GAP, y0 = (i * Y.v[a] + j * Y.v[b]) * GAP, z0 = (i * d.v[a] + j * d.v[b]) * GAP;
      int32_t g = from_[c], end = to_[c];
      span(z0 - mid * 64, zm, half * 64, g, end), span(x0, xm, wide * 64, g, end), span(y0, ym, tall * 64, g, end);
      for (; g <= end; g++) {
        const int32_t z = (z0 + g * zm) >> 6;
        if (z > high || z <= low) continue;
        const int32_t x = (x0 + g * xm) >> 6, y = (y0 + g * ym) >> 6, p = 4096 - ((z * near) >> 18), r = (z * round) >> 18;
        const int32_t px = ((x * p - y * r) >> 12) + 8192, py = ((x * r + y * p) >> 12) + 16384;
        if (((uint32_t)px >= 16128) | ((uint32_t)py >= 32512)) continue;
        const int32_t one = (i + j + g) & 1, du = (px - lampx[one]) >> 8, dv = (py - lampy[one]) >> 8, s = (near_[one][64 + ((z * sort) >> 16)] * fall[(du * du + dv * dv) >> 6]) >> 8, fx = px & 255, fy = py & 255, o = (py >> 8) * W_ + (px >> 8), side = one << 2, right = s * fx, left = (s << 8) - right;
        if (s < 24) continue;  // too far from its lamp to be seen
        uint8_t *const own = hi[one] + o, *const both = lo + o;
        add(own, both, side, (left * (256 - fy)) >> 16), add(own + 1, both + 1, side, (right * (256 - fy)) >> 16);
        add(own + W_, both + W_, side, (left * fy) >> 16), add(own + W_ + 1, both + W_ + 1, side, (right * fy) >> 16);
      }
    }
  }
  for (int32_t y = 0, i = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, i++) {
    const uint32_t q = tint[0][hi[0][i]] + tint[1][hi[1][i]];
    PFCanvas::setPixel(x, y, (uint8_t)least(255, q & 1023), (uint8_t)least(255, (q >> 10) & 1023), (uint8_t)least(255, q >> 20));
  }
  PFCanvas::present();
}
}  // namespace ZoneAxis
