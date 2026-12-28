// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Solid Angle
// Author:  patternflow-lab
// Lineage: original, pattern round 752
// Twin:    incoming/pattern-study/patterns/solid-angle.js (the JavaScript is the source of truth)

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

constexpr int32_t ROW_ = 65, CURVE = 393216, MOST = 10;
constexpr uint32_t LIGHT[60] = {
  0x000000, 0x2a0400, 0xb82a00, 0xff7a14, 0xfff0c8, 0xffffff, 0x000000, 0x00061e, 0x0038a8, 0x1e8cff, 0xdcf4ff, 0xffffff,
  0x000000, 0x200c00, 0xa05000, 0xffb428, 0xfff8d8, 0xffffff, 0x000000, 0x0a0024, 0x3a14a8, 0x7864ff, 0xece6ff, 0xffffff,
  0x000000, 0x240010, 0xa80a3c, 0xff5a5a, 0xffe8dc, 0xffffff, 0x000000, 0x000f14, 0x00505c, 0x14b49c, 0xdcfff0, 0xffffff,
  0x000000, 0x200000, 0xa00800, 0xff3c14, 0xffe4c8, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
  0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
};
constexpr int32_t AT[6] = {0, 52, 196, 392, 528, 900};
constexpr int32_t SPACE_[5] = {2731, 2048, 1365, 1024, 683};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float twistK = 0.0f, slabsK = 2.0f, facesK = 0.0f, lightK = 0.06f;  // where the Lab opens them

struct Slab { int32_t x1, y1, x2, y2, mid, front, back, a, w; uint32_t know, pos, rel; bool hue; };
struct Seen { int32_t a, b; uint32_t side, sig; };
static int16_t sin_[1024];
static uint16_t atan_[1025];
static uint32_t tint[2][1024];
static Slab slab[MOST];
static Seen seen[ROW_ * 5];
static bool have[ROW_ * 5];
static uint8_t live[MOST];
static int32_t k_[4], want[4], us = 0, n_ = 0, m_ = 0, lit = -1, flip = 0, far_ = 0, per = 0;
static uint32_t turn = 0, off = 0, slow = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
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
  us = 0, lit = -1, flip = 0, first = true;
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
    turn = 9u << 20, off = 1u << 19, slow = 0;
  }
  for (int i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += e ? e : (d > 0) - (d < 0); }
  turn += ms * 1472, slow += ms * 2, off += ms * (83886 / space());
  if (input.btnPressed[0]) flip = flip + 32768 > 65535 ? 65535 : flip + 32768;
  int32_t go = 8 + (flip >> 7);
  go = ms * (go > 70 ? 70 : go);
  if (go > flip) go = flip;
  flip -= go, turn += (uint32_t)go * 256;
}

static inline int32_t cross(const Slab& s, int32_t x, int32_t y) { return (s.x1 - x) * (s.y2 - y) - (s.x2 - x) * (s.y1 - y); }

static int32_t root(int32_t v) { int32_t r = 0; for (int32_t b = 1 << 11; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }

static int32_t place() {
  const int32_t d = space(), k = k_[0], sway = sine(slow), o1 = 448 + ((sine(slow * 3 >> 1) * 64) >> 14), o2 = (d * 9) >> 4, out = o1 < o2 ? o1 : o2;
  const int32_t twist = (k < 0 ? 12500 + ((k * 12500) >> 8) : 12500 + ((k * 20268) >> 8)) + ((sway * 1500) >> 14) * (k < 0 ? 256 + k : 256 - k) / 256;
  const int32_t h = d >> 1, reach = root(h * h + out * out) * 248 >> 8, part = (int32_t)(off & 1048575) >> 8, many = (2048 + d * 2) / d + 1;
  const uint32_t base = off >> 20;
  n_ = 0;
  for (int32_t r = -many; r <= many; r++) {
    const int32_t p = r * 4096 - part, y = 2048 + ((p * d) >> 12);
    if (y < -2 * d || y > 4096 + 2 * d || n_ >= MOST) continue;
    const bool e = (base + r) & 1;
    const uint32_t a = (turn >> 8) + (uint32_t)((p * twist) >> 12);
    const int32_t x = 1024 + (e ? out : -out), c = (sine(a + 16384) * reach) >> 14, v = (sine(a) * reach) >> 14;
    Slab& s = slab[n_++];
    s.x1 = x - c, s.y1 = y - v, s.x2 = x + c, s.y2 = y + v, s.mid = y, s.hue = e;
    s.front = e && k_[2] < 0 ? 256 + k_[2] : 256, s.back = k_[2] > 0 ? k_[2] : 0;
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

static void solve(Seen& o, int32_t x, int32_t y) {  // what an LED sees
  uint32_t side = 0, sig = 0;
  int32_t a = 0, b = 0, lo[MOST], hi[MOST];
  for (int32_t q = 0; q < m_; q++) {
    const int32_t i = live[q];
    Slab& s = slab[i];
    const int32_t u = s.x1 - x, v = s.y1 - y, z = s.x2 - x, t = s.y2 - y, f = angle(u, v), g = angle(z, t);
    const bool up = u * t - z * v > 0;
    int32_t w = (up ? g - f : f - g) & 65535;
    if (w > 32768) w = w > 49152 ? 0 : 32768;
    side |= (uint32_t)up << i, s.a = up ? f : g, s.w = w;
  }
  for (int32_t q = 0; q < m_; q++) {
    const int32_t i = live[q];
    const Slab& s = slab[i];
    const bool up = (side >> i) & 1;
    const int32_t shine = up ? s.front : s.back, w = s.w;
    if (!shine) continue;
    const uint32_t m = (s.know & (up ? s.pos : ~s.pos)) | (~s.know & (side ^ s.rel));
    int32_t n = 0, left = w;
    for (int32_t r = 0; r < m_; r++) {
      const int32_t j = live[r];
      if (j == i || !((m >> j) & 1)) continue;
      const int32_t c = (int16_t)(slab[j].a - s.a), l = c > 0 ? c : 0, e = c + slab[j].w, h = w < e ? w : e;
      if (h <= l) continue;
      sig = sig * 37 + i * 40 + j * 4 + (c > 0) * 2 + (e < w);
      int32_t k = n++;
      while (k > 0 && lo[k - 1] > l) lo[k] = lo[k - 1], hi[k] = hi[k - 1], k--;
      lo[k] = l, hi[k] = h;
    }
    for (int32_t k = 0, e = 0; k < n; k++) if (hi[k] > e) left -= hi[k] - (lo[k] > e ? lo[k] : e), e = hi[k];
    const int32_t gap = s.mid - y, dim = clip(((far_ - (gap < 0 ? -gap : gap)) * per) >> 12, 0, 256);
    left = (left * ((shine * dim) >> 8)) >> 8;
    if (s.hue ^ up ^ true) b += left; else a += left;
  }
  o.a = a, o.b = b, o.side = side, o.sig = sig;
}

static void light() {
  const int32_t l = lit >> 6 > 3 ? 3 : lit >> 6, f = lit - l * 64;
  for (int32_t h = 0; h < 2; h++) {
    int32_t ink[6][3];
    for (int32_t n = 0; n < 6; n++) for (int32_t z = 0; z < 3; z++) ink[n][z] = (int32_t)(((LIGHT[l * 12 + h * 6 + n] >> (16 - z * 8)) & 255) * (64 - f) + ((LIGHT[l * 12 + 12 + h * 6 + n] >> (16 - z * 8)) & 255) * f) >> 6;
    for (int32_t v = 0; v < 1024; v++) {
      const int32_t y = v * v * 1280 / (v * v + CURVE);
      int32_t i = 0;
      while (i < 4 && y > AT[i + 1]) i++;
      const int32_t g = (y - AT[i]) * 256 / (AT[i + 1] - AT[i]);
      uint32_t c = 0;
      for (int32_t z = 0; z < 3; z++) c = c * 1024 + ((ink[i][z] * (256 - g) + ink[i + 1][z] * g) >> 8);
      tint[h][v] = c;
    }
  }
}

static inline void put(int32_t x, int32_t y, int32_t a, int32_t b) {
  a >>= 6, b >>= 6;
  const uint32_t c = tint[0][a > 1023 ? 1023 : a] + tint[1][b > 1023 ? 1023 : b], r = c >> 20, g = (c >> 10) & 1023, l = c & 1023;
  PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, l > 255 ? 255 : l);
}
static int32_t top = 0;
static inline Seen& need(int32_t x, int32_t r) {
  const int32_t o = r * ROW_ + x;
  if (!have[o]) have[o] = true, solve(seen[o], x * 32 + 16, (top + r) * 32 + 16);
  return seen[o];
}
static inline bool near(int32_t x, int32_t r, int32_t e, int32_t m) {
  const int32_t l = (x - m) * 32, t = (top + r - m) * 32;
  const uint32_t g = (e + 2 * m) * 32;
  for (int32_t q = 0; q < m_; q++) {
    const Slab& s = slab[live[q]];
    if (((uint32_t)(s.x1 - l) < g && (uint32_t)(s.y1 - t) < g) || ((uint32_t)(s.x2 - l) < g && (uint32_t)(s.y2 - t) < g)) return true;
  }
  return false;
}
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t d = place();
  if (k_[3] != lit) lit = k_[3], light();
  far_ = d * 5 / 2, per = (512 << 12) / d;
  for (int32_t y = 0; y < FRAME_H; y += 4) {
    top = y, m_ = 0;
    for (int32_t i = 0; i < n_; i++) if (d * 5 / 2 + 64 - mag(slab[i].mid - (y * 32 + 64)) > 0) live[m_++] = (uint8_t)i;
    if (y) for (int32_t x = 0; x < ROW_; x++) seen[x] = seen[4 * ROW_ + x], have[x] = have[4 * ROW_ + x];
    for (int32_t o = y ? ROW_ : 0; o < ROW_ * 5; o++) have[o] = false;
    for (int32_t x = 0; x < FRAME_W; x += 4) {
      const Seen &p = need(x, 0), &q = need(x + 4, 0), &u = need(x, 4), &v = need(x + 4, 4);
      const bool flat = p.side == q.side && p.side == u.side && p.side == v.side;
      if (flat && p.sig == q.sig && p.sig == u.sig && p.sig == v.sig && !near(x, 0, 4, 8)) {
        for (int32_t r = 0; r < 4; r++) for (int32_t c = 0; c < 4; c++)
          put(x + c, y + r, ((p.a * (4 - c) + q.a * c) * (4 - r) + (u.a * (4 - c) + v.a * c) * r) >> 4, ((p.b * (4 - c) + q.b * c) * (4 - r) + (u.b * (4 - c) + v.b * c) * r) >> 4);
        continue;
      }
      const Seen &z = need(x + 2, 2), &f0 = need(x + 2, 0), &f1 = need(x, 2), &f2 = need(x + 4, 2), &f3 = need(x + 2, 4);
      const bool calm = flat && z.side == p.side && mag(z.a * 4 - p.a - q.a - u.a - v.a) < 700 && mag(f0.a * 2 - p.a - q.a) < 350 && mag(f1.a * 2 - p.a - u.a) < 350 && mag(f2.a * 2 - q.a - v.a) < 350 && mag(f3.a * 2 - u.a - v.a) < 350 &&
        mag(z.b * 4 - p.b - q.b - u.b - v.b) < 700 && mag(f0.b * 2 - p.b - q.b) < 350 && mag(f1.b * 2 - p.b - u.b) < 350 && mag(f2.b * 2 - q.b - v.b) < 350 && mag(f3.b * 2 - u.b - v.b) < 350;
      for (int32_t g = 0; g < 4; g++) {
        const int32_t a = x + (g & 1) * 2, b = (g >> 1) * 2;
        const Seen &i = need(a, b), &j = need(a + 2, b), &k = need(a, b + 2), &l = need(a + 2, b + 2);
        const bool ok = calm || (i.side == j.side && i.side == k.side && i.side == l.side && i.sig == j.sig && i.sig == k.sig && i.sig == l.sig && !near(a, b, 2, 3));
        put(a, y + b, i.a, i.b);
        if (ok) {
          put(a + 1, y + b, (i.a + j.a) >> 1, (i.b + j.b) >> 1);
          put(a, y + b + 1, (i.a + k.a) >> 1, (i.b + k.b) >> 1);
          put(a + 1, y + b + 1, (i.a + j.a + k.a + l.a) >> 2, (i.b + j.b + k.b + l.b) >> 2);
        } else for (int32_t e = 1; e < 4; e++) { const Seen& o = need(a + (e & 1), b + (e >> 1)); put(a + (e & 1), y + b + (e >> 1), o.a, o.b); }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace SolidAngle
