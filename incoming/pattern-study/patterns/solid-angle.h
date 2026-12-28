// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Solid Angle
// Author:  patternflow-lab
// Lineage: original, pattern round 752
// Twin:    incoming/pattern-study/patterns/solid-angle.js (the JavaScript is the source of truth)
//
// The device's copy of Solid Angle, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. All there is to see is worked out at one LED in sixteen, and the light
// between four of those is even as long as the same slabs hide the same lamps
// from each. Where they do not, five more places are looked at, or all sixteen
// where a slab lies across them. One half of the panel is done in a frame and
// the other half in the next, and then the two are shown together.
//
// Only the knobs are floats, and libm is never called. The picture that is
// shown and half of the next one take 36 KB, asked for once in setup(). The
// rest is 24 KB, 9 of them for the two lamps' colours and 7 for what is seen
// from the corners.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SolidAngle {
const char* NAME = "Solid Angle";
const char* const KNOB_LABELS[4] = {"Twist", "Slabs", "Faces", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

// Everything after this line is whole numbers. An LED is 32 long and a turn is 65536.
constexpr int32_t MOST = 10;  // the most slabs there can be
constexpr int32_t CURVE = 393216, FULL = 1100;  // how soon more light stops looking brighter, and one more than the most light there is
constexpr int32_t EDGE = 6;  // this near to the end of a slab, where it lies is worked out for every LED
constexpr int32_t TWIST = 12500, LINGER = 4600, BACK = 80;  // how far a slab is turned from the one above it with the knob in the middle, how much longer a lamp shines into the panel than off it, and how bright the backs get, out of 256
constexpr uint32_t LIGHT[60] = {  // two lamps to each place of the knob: black, a glow, the colour, the same brighter, nearly white, and white
  0x000000, 0x2a0400, 0xb82a00, 0xff7a14, 0xfff0c8, 0xffffff, 0x000000, 0x00061e, 0x0038a8, 0x1e8cff, 0xdcf4ff, 0xffffff,
  0x000000, 0x200c00, 0xa05000, 0xffb428, 0xfff8d8, 0xffffff, 0x000000, 0x0a0024, 0x3a14a8, 0x7864ff, 0xece6ff, 0xffffff,
  0x000000, 0x240010, 0xa80a3c, 0xff5a5a, 0xffe8dc, 0xffffff, 0x000000, 0x000f14, 0x00505c, 0x14b49c, 0xdcfff0, 0xffffff,
  0x000000, 0x200000, 0xa00800, 0xff3c14, 0xffe4c8, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
  0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
};
constexpr int32_t AT[6] = {0, 52, 196, 392, 528, 1140};  // where on the way up each of them is
constexpr int32_t SPACE_[5] = {2350, 1850, 1365, 1180, 1024};  // from one slab to the next
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float twistK = 0.0f, slabsK = 2.0f, facesK = 0.0f, lightK = 0.06f;  // where the Lab opens them

struct Slab {  // where it is, how bright its two sides are, where it starts and how wide it is from the place in hand, and which of the others lie to one side of it
  int32_t x1, y1, x2, y2, mid, len, front, back, a, w; uint32_t know, pos, rel; bool hue;
};
struct Seen { int32_t f, g, left; uint32_t sig, who; };  // where the two ends of a slab are from there, how much light its lamp gives, and which slabs hide it in what order
static int16_t sin_[1024];
static uint16_t atan_[1025];
static uint32_t tint[2][FULL];
static Slab slab[MOST];
static Seen seen[2][17][MOST];
static uint32_t sides[2][17], broad[2][17], close_[2][17];  // the lamps each corner sees, the slabs that look wide from it, and those that pass close by
static int32_t at[MOST][16], wide[MOST][16];  // where a slab starts and how wide it is from each of the LEDs in hand
static uint32_t from[16];  // which lamps each of them sees
static int32_t across[16], share[16];  // which slab runs through it, and how much of the LED is on the side its middle is on
static int32_t k_[4], want[4], us = 0, n_ = 0, lit = -1, flip = 0, far_ = 0, per = 0;
static uint32_t turn = 0, off = 0, slow = 0;
static bool first = true, fresh = true, low = false;
static uint8_t *kept = nullptr, *into = nullptr;  // the picture, and after it the upper half of the next one, which waits there for the lower half

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sine(uint32_t a) {  // 65536 is a turn
  const uint32_t i = (a >> 6) & 1023;
  const int32_t v = sin_[i];
  return v + (((sin_[(i + 1) & 1023] - v) * (int32_t)(a & 63)) >> 6);
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14;
    sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v;
  }
  for (int32_t i = 0, a = 0; i <= 1024; i++) {
    while (a < 8192 && sine(a + 1) * 1024 <= sine(16384 + a + 1) * i) a++;
    atan_[i] = (uint16_t)a;
  }
  us = 0, lit = -1, flip = 0, first = fresh = true, low = false;
  if (!kept) kept = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 9 / 2);
}

static inline int32_t angle(int32_t x, int32_t y) {  // which way (x, y) lies
  const uint32_t u = x < 0 ? -x : x, v = y < 0 ? -y : y;
  if (!(u | v)) return 0;
  const int32_t a = u > v ? atan_[(v << 10) / u] : 16384 - atan_[(u << 10) / v], b = x < 0 ? 32768 - a : a;
  return (y < 0 ? -b : b) & 65535;
}

static int32_t space() {
  const int32_t i = k_[1] >> 8 > 3 ? 3 : k_[1] >> 8, f = k_[1] - i * 256;
  return (SPACE_[i] * (256 - f) + SPACE_[i + 1] * f) >> 8;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&twistK, &slabsK, &facesK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = us / 1000;
  us -= ms * 1000;
  if (first) {
    first = false;
    for (int i = 0; i < 4; i++) k_[i] = want[i];
    turn = 1u << 20, off = 892000, slow = 0;
  }
  for (int i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += e ? e : (d > 0) - (d < 0); }
  turn += ms * 1472, slow += ms * 2, off += ms * (83886 / space());
  if (input.btnPressed[0]) flip = flip + 32768 > 65535 ? 65535 : flip + 32768;
  int32_t go = 8 + (flip >> 7);
  go = ms * (go > 70 ? 70 : go);
  if (go > flip) go = flip;
  flip -= go, turn += (uint32_t)go * 256;
}

static inline int32_t cross(const Slab& s, int32_t x, int32_t y) { return (s.x1 - x) * (s.y2 - y) - (s.x2 - x) * (s.y1 - y); }  // more than nothing on the side its lamp shines to

static int32_t root(int32_t v) { int32_t r = 0; for (int32_t b = 1 << 11; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }

static int32_t place() {  // where the slabs are now, and which of them lie wholly to one side of which
  const int32_t d = space(), k = k_[0], sway = sine(slow), o1 = 448 + ((sine(slow * 3 >> 1) * 64) >> 14), o2 = (d * 9) >> 4, out = o1 < o2 ? o1 : o2;
  const int32_t twist = TWIST + ((k * (k < 0 ? TWIST : 32768 - TWIST)) >> 8) + ((sway * 1500) >> 14) * (k < 0 ? 256 + k : 256 - k) / 256;
  const int32_t h = d >> 1, reach = root(h * h + out * out) * 248 >> 8, part = (int32_t)(off & 1048575) >> 8, many = (2048 + d * 2) / d + 1;
  const uint32_t base = off >> 20;
  const int32_t linger = -((LINGER * (256 - mag(k))) >> 8);  // a lamp hurries while it shines off the panel
  n_ = 0;
  for (int32_t r = -many; r <= many; r++) {
    const int32_t p = r * 4096 - part, y = 2048 + ((p * d) >> 12), out_ = y < 0 ? -y : y - 4096;
    if (out_ * 2 > d || n_ >= MOST) continue;
    const bool e = (base + r) & 1;
    const uint32_t b = (turn >> 8) + (uint32_t)((p * twist) >> 12), a = b + (uint32_t)((sine(b - (e ? 16384 : 49152)) * linger) >> 14);
    const int32_t size = (clip(256 - out_ * 512 / d, 0, 256) * reach) >> 8;  // a slab grows while it comes in and shrinks while it leaves
    if (size < 32) continue;
    const int32_t x = 1024 + (e ? out : -out), c = (sine(a + 16384) * size) >> 14, v = (sine(a) * size) >> 14;
    Slab& s = slab[n_++];
    s.x1 = x - c, s.y1 = y - v, s.x2 = x + c, s.y2 = y + v, s.mid = y, s.len = size * 2, s.hue = e;
    s.front = e && k_[2] < 0 ? 256 + k_[2] : 256, s.back = k_[2] > 0 ? (k_[2] * BACK) >> 8 : 0;
  }
  for (int32_t i = 0; i < n_; i++) {
    Slab& s = slab[i];
    s.know = s.pos = 0;
    for (int32_t j = 0; j < n_; j++) if (j != i) {
      const bool a = cross(s, slab[j].x1, slab[j].y1) > 0, b = cross(s, slab[j].x2, slab[j].y2) > 0;
      if (a == b) s.know |= 1u << j, s.pos |= (uint32_t)a << j;
    }
  }
  for (int32_t i = 0; i < n_; i++) { slab[i].rel = 0; for (int32_t j = 0; j < n_; j++) slab[i].rel |= ((slab[j].pos >> i) & 1u) << j; }
  return d;
}

static uint32_t sig, who;
static inline int32_t clear(int32_t i, uint32_t m) {  // how much of face i is left when the slabs in m stand before it
  int32_t n = 0, lo[MOST], hi[MOST];
  const int32_t a = slab[i].a, w = slab[i].w;
  int32_t left = w;
  uint32_t mark = 0, seen_ = 0;
  for (; m; m &= m - 1) {
    const int32_t j = __builtin_ctz(m), c = (int16_t)(slab[j].a - a), e = c + slab[j].w;
    if (e <= 0 || c >= w) continue;
    const int32_t l = c > 0 ? c : 0, h = w < e ? w : e;
    seen_ |= 1u << j, mark = mark * 37 + j * 4 + (c > 0) * 2 + (e < w);
    int32_t k = n++;
    while (k > 0 && lo[k - 1] > l) lo[k] = lo[k - 1], hi[k] = hi[k - 1], k--;
    lo[k] = l, hi[k] = h;
  }
  sig = mark, who = seen_;
  for (int32_t k = 0, e = 0; k < n; k++) if (hi[k] > e) left -= hi[k] - (lo[k] > e ? lo[k] : e), e = hi[k];
  return left;
}
static uint32_t last = 0xffffffffu, nearer[MOST];  // for every slab the ones that stand nearer, from where last was looked at
static inline uint32_t before(int32_t i, uint32_t side) {  // the slabs that stand nearer than face i, from a place that sees the lamps in side
  const Slab& s = slab[i];
  return ((s.know & ((side >> i) & 1 ? s.pos : ~s.pos)) | (~s.know & (side ^ s.rel))) & ~(1u << i);
}
// A lamp reaches two slabs along.
static inline int32_t dim(int32_t i, int32_t y) { return clip(((far_ - mag(slab[i].mid - y)) * per) >> 12, 0, 256); }

static uint32_t live(int32_t y) {  // the slabs near enough to that row to light it
  uint32_t m = 0;
  for (int32_t i = 0; i < n_; i++) if (mag(slab[i].mid - y) < far_ + 200) m |= 1u << i;
  return m;
}
static int32_t dims[MOST][5];
static void look(int32_t t, int32_t k, uint32_t all, int32_t y) {  // everything there is to see from one LED in sixteen
  Seen* const o = seen[t][k];
  const int32_t x = k * 128 + 16;
  uint32_t side = 0, big = 0, on = 0;
  for (uint32_t m = all; m; m &= m - 1) {
    const int32_t i = __builtin_ctz(m);
    Slab& s = slab[i];
    const int32_t u = s.x1 - x, v = s.y1 - y, z = s.x2 - x, t = s.y2 - y, f = angle(u, v), g = angle(z, t);
    const bool up = u * t - z * v > 0;
    const int32_t d = (up ? g - f : f - g) & 65535;
    side |= (uint32_t)up << i, o[i].f = f, o[i].g = g, s.a = up ? f : g, s.w = d > 32768 ? (d > 49152 ? 0 : 32768) : d;
    if (s.w > 8192) { big |= 1u << i; if (s.w > 31400) on |= 1u << i; }
  }
  sides[t][k] = side, broad[t][k] = big, close_[t][k] = on;
  if (side != last) { last = side; for (uint32_t m = all; m; m &= m - 1) { const int32_t i = __builtin_ctz(m); nearer[i] = before(i, side) & all; } }
  for (uint32_t m = all; m; m &= m - 1) {
    const int32_t i = __builtin_ctz(m), shine = (side >> i) & 1 ? slab[i].front : slab[i].back;
    if (shine) o[i].left = (clear(i, nearer[i]) * ((shine * dims[i][0]) >> 8)) >> 8, o[i].sig = sig, o[i].who = who;
    else o[i].left = 0, o[i].sig = o[i].who = 0;
  }
}
static uint32_t row(int32_t y) {  // the same for a row of them
  const uint32_t m = live(y * 32 + 16);
  last = 0xffffffffu;
  for (int32_t i = 0; i < n_; i++) dims[i][0] = dim(i, y * 32 + 16);
  for (int32_t k = 0; k <= 16; k++) look((y >> 2) & 1, k, m, y * 32 + 16);
  return m;
}
static int32_t bx, by;  // the sixteen LEDs in hand
static const Seen* p_[4];
static uint32_t tip, cut;  // slabs that end near here, and slabs that lie across these sixteen
static bool fine;  // whether all sixteen are looked at, or the five places half way between the corners
constexpr int32_t HALF_X[5] = {2, 0, 2, 4, 2}, HALF_Y[5] = {0, 2, 2, 2, 4};
static inline void half(int32_t o, int32_t a, int32_t b, int32_t c, int32_t* v) { v[0] = o + (a >> 1), v[1] = o + (b >> 1), v[2] = o + ((a + b + c) >> 2), v[3] = o + ((a + c) >> 1), v[4] = o + ((b + c) >> 1); }
static void make(uint32_t need, uint32_t s0) {  // where slabs start and how wide they are, from each of those places
  const int32_t n = fine ? 16 : 5, whole = (1 << n) - 1;
  for (int32_t e = 0; e < n; e++) from[e] = s0, across[e] = -1;
  for (; need; need &= need - 1) {
    const int32_t j = __builtin_ctz(need);
    const bool lies = (cut >> j) & 1;
    const Slab& q = slab[j];
    const int32_t f0 = p_[0][j].f, g0 = p_[0][j].g;
    int32_t f[16], g[16];
    uint32_t bits = 0;
    if ((tip >> j) & 1) for (int32_t e = 0; e < n; e++) {
      const int32_t x = (bx + (fine ? e & 3 : HALF_X[e])) * 32 + 16, y = (by + (fine ? e >> 2 : HALF_Y[e])) * 32 + 16;
      f[e] = angle(q.x1 - x, q.y1 - y), g[e] = angle(q.x2 - x, q.y2 - y);
    } else {
      const int32_t f1 = (int16_t)(p_[1][j].f - f0), f2 = (int16_t)(p_[2][j].f - f0), f3 = (int16_t)(p_[3][j].f - f0), g1 = (int16_t)(p_[1][j].g - g0), g2 = (int16_t)(p_[2][j].g - g0), g3 = (int16_t)(p_[3][j].g - g0);
      if (!fine) half(f0, f1, f2, f3, f), half(g0, g1, g2, g3, g);
      else for (int32_t r = 0, e = 0; r < 4; r++) {
        int32_t u = f0 * 16 + f2 * 4 * r, v = g0 * 16 + g2 * 4 * r;
        const int32_t du = f1 * (4 - r) + (f3 - f2) * r, dv = g1 * (4 - r) + (g3 - g2) * r;
        for (int32_t c = 0; c < 4; c++, e++, u += du, v += dv) f[e] = u >> 4, g[e] = v >> 4;
      }
    }
    const int32_t dx = q.y1 - q.y2, dy = q.x2 - q.x1, t0 = lies ? cross(q, bx * 32 + 16, by * 32 + 16) : 0;
    for (int32_t e = 0; e < n; e++) {
      const int32_t t = lies ? t0 + ((fine ? e & 3 : HALF_X[e]) * dx + (fine ? e >> 2 : HALF_Y[e]) * dy) * 32 : (int16_t)(g[e] - f[e]);
      const bool up = t > 0;
      const int32_t z = (up ? g[e] - f[e] : f[e] - g[e]) & 65535, w = z > 32768 ? (z > 49152 ? 0 : 32768) : z;
      at[j][e] = up ? f[e] : g[e], wide[j][e] = w, bits |= (uint32_t)up << e;
      if (lies && w > 16384 && mag(t) < q.len * 16) across[e] = j, share[e] = 128 + mag(t) * 8 / q.len;
    }
    if ((int32_t)bits != ((s0 >> j) & 1 ? whole : 0)) for (int32_t e = 0; e < n; e++) from[e] = (from[e] & ~(1u << j)) | ((bits >> e) & 1) << j;
  }
}
static int32_t sum[2][16], past[2][16];  // light of the two colours, and the same from the other side of the slab that runs through the LED
static void part(int32_t i, uint32_t near) {  // face i, where it changes among these sixteen which slabs hide it
  const Slab& s = slab[i];
  const int32_t n = fine ? 16 : 5;
  uint32_t was = from[0], in = before(i, was) & near;
  for (int32_t e = 0; e < n; e++) {
    const uint32_t side = from[e];
    if (side != was) was = side, in = before(i, side) & near;
    const int32_t j = across[e], fade = dims[i][fine ? e >> 2 : HALF_Y[e]];
    const bool u = (side >> i) & 1;
    const int32_t shine = u ? s.front : s.back;
    if (shine) {
      const int32_t a = at[i][e], w = wide[i][e];
      int32_t v = w, l1 = 0, h1 = 0;
      for (uint32_t r = in; r; r &= r - 1) {
        const int32_t j = __builtin_ctz(r), c = (int16_t)(at[j][e] - a), z = c + wide[j][e];
        if (z <= 0 || c >= w) continue;
        const int32_t l = c > 0 ? c : 0, t = z < w ? z : w;
        if (!h1) l1 = l, h1 = t;
        else if (l <= h1 && l1 <= t) { if (l < l1) l1 = l; if (t > h1) h1 = t; }
        else {  // two gaps or more, which is rare
          for (uint32_t m = in | 1u << i; m; m &= m - 1) { const int32_t q = __builtin_ctz(m); slab[q].a = at[q][e], slab[q].w = wide[q][e]; }
          v = clear(i, in), l1 = h1 = 0;
          break;
        }
      }
      sum[s.hue ^ u ^ true][e] += ((v - h1 + l1) * ((shine * fade) >> 8)) >> 8;
    }
    if (j < 0) continue;
    const uint32_t other = side ^ 1u << j, all = before(i, other) & near;
    const bool p = (other >> i) & 1;
    const int32_t glow = p ? s.front : s.back;
    if (!glow) continue;
    for (uint32_t m = all | 1u << i; m; m &= m - 1) { const int32_t q = __builtin_ctz(m); slab[q].a = at[q][e] + (q == j ? wide[q][e] : 0), slab[q].w = q == j ? 32768 : wide[q][e]; }
    past[s.hue ^ p ^ true][e] += (clear(i, all) * ((glow * fade) >> 8)) >> 8;
  }
}

static void light() {  // the colours, when the knob has moved
  const int32_t l = lit >> 6 > 3 ? 3 : lit >> 6, f = lit - l * 64;
  for (int32_t h = 0; h < 2; h++) {
    int32_t ink[6][3];
    for (int32_t n = 0; n < 6; n++) for (int32_t z = 0; z < 3; z++) ink[n][z] = (int32_t)(((LIGHT[l * 12 + h * 6 + n] >> (16 - z * 8)) & 255) * (64 - f) + ((LIGHT[l * 12 + 12 + h * 6 + n] >> (16 - z * 8)) & 255) * f) >> 6;
    for (int32_t v = 0; v < FULL; v++) {
      const int32_t y = v * v * 1500 / (v * v + CURVE);
      int32_t i = 0;
      while (i < 4 && y > AT[i + 1]) i++;
      const int32_t g = (y - AT[i]) * 256 / (AT[i + 1] - AT[i]);
      uint32_t c = 0;
      for (int32_t z = 0; z < 3; z++) c = c * 1024 + ((ink[i][z] * (256 - g) + ink[i + 1][z] * g) >> 8);
      tint[h][v] = c;
    }
  }
}

static inline uint32_t ink(int32_t u, int32_t v) {  // the light of both colours, ten bits to each of red, green and blue
  const uint32_t z = tint[0][u >> 6] + tint[1][v >> 6], more = z & 0x10040100u;
  return z | (more - (more >> 8));
}
static inline void put(int32_t x, int32_t y, uint32_t z) {
  uint8_t* o = into + (y * FRAME_W + x) * 3;
  o[0] = (uint8_t)(z >> 20), o[1] = (uint8_t)(z >> 10), o[2] = (uint8_t)z;
}
static uint32_t tips[16], pins[16];  // for every sixteen LEDs in this row of them, the slabs that end near it, and those that end in it or next to it
static void ends(int32_t i, int32_t x, int32_t y, int32_t m, uint32_t* o) {
  y -= by * 32;
  if (y < -m * 32 || y >= (4 + m) * 32) return;
  int32_t a = (x - (4 + m) * 32 + 128) >> 7, b = (x + m * 32) >> 7;
  for (a = a < 0 ? 0 : a, b = b > 15 ? 15 : b; a <= b; a++) o[a] |= 1u << i;
}

static void paint() {  // the light on one half of the panel. The other half has its turn in the next frame, and then both are shown
  const int32_t end = low ? FRAME_H : FRAME_H / 2;
  if (!low) {
    const int32_t d = place();
    far_ = d * 2, per = (512 << 12) / d;
    if (k_[3] != lit) lit = k_[3], light();
  }
  by = low ? FRAME_H / 2 : 0, into = low ? kept : kept + FRAME_W * FRAME_H * 3;
  memset(into + by * FRAME_W * 3, 0, FRAME_W * FRAME_H / 2 * 3);
  uint32_t m0 = row(by);
  for (; by < end; by += 4) {
    const uint32_t m1 = row(by + 4), all = m0 & m1;
    m0 = m1;
    const int32_t top = (by >> 2) & 1;
    memset(tips, 0, sizeof(tips)), memset(pins, 0, sizeof(pins));
    for (int32_t i = 0; i < n_; i++) {
      const Slab& s = slab[i];
      for (int32_t q = 0; q < 5; q++) dims[i][q] = dim(i, (by + q) * 32 + 16);
      ends(i, s.x1, s.y1, EDGE, tips), ends(i, s.x2, s.y2, EDGE, tips), ends(i, s.x1, s.y1, 2, pins), ends(i, s.x2, s.y2, 2, pins);
    }
    for (bx = 0; bx < FRAME_W; bx += 4) {
      const int32_t k = bx >> 2;
      p_[0] = seen[top][k], p_[1] = seen[top][k + 1], p_[2] = seen[top ^ 1][k], p_[3] = seen[top ^ 1][k + 1];
      const uint32_t s0 = sides[top][k], s1 = sides[top][k + 1], s2 = sides[top ^ 1][k], s3 = sides[top ^ 1][k + 1], same = ~((s0 ^ s1) | (s0 ^ s2) | (s0 ^ s3));
      tip = tips[k];
      cut = pins[k] | close_[top][k] | close_[top][k + 1] | close_[top ^ 1][k] | close_[top ^ 1][k + 1] | (~same & (broad[top][k] | broad[top][k + 1] | broad[top ^ 1][k] | broad[top ^ 1][k + 1]));
      tip &= all, cut &= all;
      fine = cut;
      int32_t v[2][4] = {{0, 0, 0, 0}, {0, 0, 0, 0}};
      uint32_t some = 0, need = 0, who_[MOST];
      for (uint32_t m = all; m; m &= m - 1) {
        const int32_t i = __builtin_ctz(m);
        const Slab& s = slab[i];
        const bool up = (s0 >> i) & 1, one = (same >> i) & 1;
        if (one && !((cut >> i) & 1) && !(up ? s.front : s.back)) continue;
        const int32_t v0 = p_[0][i].left, v1 = p_[1][i].left, v2 = p_[2][i].left, v3 = p_[3][i].left;
        const uint32_t w = p_[0][i].who | p_[1][i].who | p_[2][i].who | p_[3][i].who;
        const uint32_t in = (tip | cut) & (before(i, s0) | ~same) & ~(1u << i);  // those of them that may stand before this lamp
        if ((cut >> i) & 1 || (one && (in || (tip >> i) & 1 || p_[0][i].sig != p_[1][i].sig || p_[0][i].sig != p_[2][i].sig || p_[0][i].sig != p_[3][i].sig) && v0 + v1 + v2 + v3 >= 1600)) {
          who_[i] = (w | in) & all, some |= 1u << i, need |= who_[i];
          if (fine) continue;
        }
        int32_t* c = v[s.hue ^ up ^ true];
        if (one) c[0] += v0, c[1] += v1, c[2] += v2, c[3] += v3;
        else c[0] += v0, v[s.hue ^ ((s1 >> i) & 1) ^ true][1] += v1, v[s.hue ^ ((s2 >> i) & 1) ^ true][2] += v2, v[s.hue ^ ((s3 >> i) & 1) ^ true][3] += v3;
      }
      if (!some && !(v[0][0] | v[0][1] | v[0][2] | v[0][3] | v[1][0] | v[1][1] | v[1][2] | v[1][3])) continue;  // nothing shines here
      if (some) {
        make(need | some, s0), memset(sum, 0, sizeof(sum));
        if (fine) memset(past, 0, sizeof(past));
        for (uint32_t m = some; m; m &= m - 1) { const int32_t i = __builtin_ctz(m); part(i, who_[i]); }
      }
      if (some && !fine) {  // the corners have it all already, and between them the rest of the light is even
        for (int32_t h = 0; h < 2; h++) {
          int32_t w[4] = {0, 0, 0, 0}, o[5];
          for (uint32_t m = some; m; m &= m - 1) { const int32_t i = __builtin_ctz(m); if ((slab[i].hue ^ ((s0 >> i) & 1) ^ true) == (h == 1)) for (int32_t q = 0; q < 4; q++) w[q] += p_[q][i].left; }
          const int32_t a = v[h][0] - w[0], b = v[h][1] - w[1], c = v[h][2] - w[2], e = v[h][3] - w[3];
          half(a, b - a, c - a, e - a, o);
          for (int32_t q = 0; q < 5; q++) sum[h][q] += o[q];
        }
        const int32_t *s = sum[0], *t = sum[1], *a = v[0], *b = v[1];
        const int32_t S[9] = {a[0], s[0], a[1], s[1], s[2], s[3], a[2], s[4], a[3]}, T[9] = {b[0], t[0], b[1], t[1], t[2], t[3], b[2], t[4], b[3]};
        for (int32_t q = 0; q < 4; q++) {
          const int32_t o = q + (q >> 1), x = bx + (q & 1) * 2, y = by + (q >> 1) * 2;
          put(x, y, ink(S[o], T[o])), put(x + 1, y, ink((S[o] + S[o + 1]) >> 1, (T[o] + T[o + 1]) >> 1));
          put(x, y + 1, ink((S[o] + S[o + 3]) >> 1, (T[o] + T[o + 3]) >> 1)), put(x + 1, y + 1, ink((S[o] + S[o + 1] + S[o + 3] + S[o + 4]) >> 2, (T[o] + T[o + 1] + T[o + 3] + T[o + 4]) >> 2));
        }
        continue;
      }
      const int32_t *a = v[0], *b = v[1];
      for (int32_t r = 0; r < 4; r++) {
        int32_t u = 4 * (a[0] * (4 - r) + a[2] * r), w = 4 * (b[0] * (4 - r) + b[2] * r);
        const int32_t du = (a[1] - a[0]) * (4 - r) + (a[3] - a[2]) * r, dw = (b[1] - b[0]) * (4 - r) + (b[3] - b[2]) * r;
        if (!some) for (int32_t c = 0; c < 4; c++, u += du, w += dw) put(bx + c, by + r, ink(u >> 4, w >> 4));
        else for (int32_t c = 0; c < 4; c++, u += du, w += dw) {
          const int32_t e = r * 4 + c;
          uint32_t z = ink((u >> 4) + sum[0][e], (w >> 4) + sum[1][e]);
          if (across[e] >= 0) {  // a slab runs through this LED, and it shows both sides
            const uint32_t q = ink((u >> 4) + past[0][e], (w >> 4) + past[1][e]), g = (uint32_t)share[e], k = 256 - g;
            z = ((z >> 20 & 255) * g + (q >> 20 & 255) * k) >> 8 << 20 | ((z >> 10 & 255) * g + (q >> 10 & 255) * k) >> 8 << 10 | ((z & 255) * g + (q & 255) * k) >> 8;
          }
          put(bx + c, by + r, z);
        }
      }
    }
  }
  if (low) memcpy(kept, kept + FRAME_W * FRAME_H * 3, FRAME_W * FRAME_H / 2 * 3);
  low = !low;
}

void draw() {
  if (!kept) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (fresh) fresh = false, paint();
  paint();
  const uint8_t* p = kept;
  for (int32_t y = 0; y < FRAME_H; y++) for (int32_t x = 0; x < FRAME_W; x++, p += 3) if (p[0] | p[1] | p[2]) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}
}  // namespace SolidAngle
