// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hanging by a Thread
// Author:  patternflow-lab
// Lineage: original, pattern round 749; a glass ball on stretched rubber bands, and the picture upside down inside it
// Twin:    incoming/pattern-study/patterns/hanging-by-a-thread.js (the JavaScript is the source of truth)
//
// The device's copy of Hanging by a Thread, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// @COST@
//
// Only the knobs are floats, and libm is never called. The bands take 6 KB, and
// nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace HangingByAThread {
const char* NAME = "Hanging by a Thread";
const char* const KNOB_LABELS[4] = {"Weight", "Bands", "Lean", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MID = 2016;  // a tick is in microseconds, 60 a second; lengths are 64ths of an LED
constexpr int32_t MOST = 7, MANY[5] = {2, 3, 5, 6, 7}, SIZE = 25 * 64, OUT = 11 * 64, TOP = 40 * 64, END = 122 * 64;  // bands, how many at each stop of the second knob, half the ball, how far outside the panel they are tied, how high the first is and how low the ball may pull one
constexpr int32_t NONE = 30000, PULL = 2800, KICK = 5000, PEAK = 8 * 64, WHOLE = 1 << 14, LOOK_ = 42 * 64, RIM = 1632 * 1632, CORE = RIM - 209716;  // no band in this column, how hard the ball is pulled down, how hard it drops when one snaps, how high that one lashes, a ground that covers everything, how far below its middle the ball looks, and how far it reaches and is certainly solid, squared
constexpr int32_t LOOKS = 5, TONES = 8;
constexpr uint32_t WHITE_ = 0xffffff, EDGE = 0x140c28;
constexpr uint32_t PAINT[LOOKS * TONES] = {  // eight a look: one is the ground, the others are bands
  0xff5fa8, 0xffd01c, 0x12b8a6, 0xffaa30, 0x3a7dff, 0x45d0ff, 0x9ade38, 0x8a4dff,
  0x2f6bff, 0x40c8ff, 0x18c8b0, 0x78f0b0, 0x5a50f0, 0x18a0c8, 0xffe03a, 0xff6cb0,
  0xffaa30, 0xffd42c, 0xff6cb0, 0xd858e8, 0x8a48f0, 0xffc070, 0xff8cc0, 0x5a48e8,
  0x30c070, 0xffe03a, 0x9ade38, 0xffaa30, 0x18b0a8, 0xff74a8, 0xd0f040, 0x3a9cff,
  0x7a4dff, 0xc864ff, 0x4a60ff, 0xff5fa8, 0x30c0ff, 0xff90d0, 0x40e0d0, 0xffb83a,
};

float weightK = 0.0f, bandsK = 2.0f, leanK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Band { int32_t on, t, tone, off, amp, va, deep, half, cut, pale; };  // on is 1 while it is strung and 2 once it has snapped
static Band band[MOST];
static int32_t high[MOST][W_], from_[MOST][W_];  // how low each is in every column, and where it was as it snapped
static int16_t thin_[MOST][W_], fat[MOST][W_];
static int32_t k_[4], want[4], sin_[1026], acc = 0, wait_ = 0, n_ = 0, t_ = 0, bx16 = 0, vx = 0, by16 = 0, vy = 0, new_ = 0, old_ = 0, open_ = 99, ox = 0, oy = 0, shake = 0, haste = 0, free_ = 0;
static bool first = true, tapped = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static int32_t root(int32_t v) {  // the whole part of a square root
  if (v <= 0) return 0;
  uint32_t n = (uint32_t)v, r = 0, b = 1u << ((31 - __builtin_clz(n)) & ~1);
  while (b) { const uint32_t t = r + b, yes = 0u - (uint32_t)(n >= t); n -= t & yes, r = (r >> 1) + (b & yes), b >>= 2; }
  return (int32_t)r;
}
static inline uint32_t mix(uint32_t a, uint32_t b, int32_t f_) {  // f of 256 of the way from a to b
  const uint32_t f = (uint32_t)f_, g = 256 - f;
  return ((((a & 0xff00ffu) * g + (b & 0xff00ffu) * f) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * g + (b & 0xff00u) * f) >> 8) & 0xff00u);
}
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023; return sin_[i] + (((sin_[i + 1] - sin_[i]) * (a & 63)) >> 6); }
static inline int32_t round_(int32_t half, int32_t tip) { return tip < half * 2 ? root(half * half - (half * 2 - tip) * (half * 2 - tip) / 4) : half; }  // how thick a band is so near its end
static inline int32_t many(int32_t k) { const int32_t a = least(3, k >> 8); return MANY[a] * 256 + (MANY[a + 1] - MANY[a]) * (k - (a << 8)); }  // 256ths of a band
static inline int32_t wide() { return clip(62 * 64 * 256 / many(k_[1]), 300, 900); }  // how wide a slack one is
static inline int32_t tied(int32_t i) { return TOP + i * (wide() + 34); }
static inline int32_t slant(int32_t x) { return (k_[2] * 10 * (x - MID)) >> 13; }

static void hang(int32_t i) {  // how low band i is in every column, and how much of its slant a row across it sees, 256ths
  const Band& b = band[i];
  int32_t* const h = high[i];
  for (int32_t x = 0; x < W_; x++) h[x] = NONE;
  if (!b.on) return;
  const int32_t a = tied(i), bx = bx16 >> 4, by = by16 >> 4;
  const auto flat = [&](int32_t x) { return a + slant(x); };  // where it would be with nothing on it
  const auto across = [](int32_t m) { return (int16_t)(65536 / root(65536 + m * m)); };
  if (b.on == 2) {  // it has snapped, and either half runs back to where it is tied, cracking like a whip
    const int32_t up = 4096 - 4096 * least(b.t, 16) / 16, lift = ((a - PEAK) * (4096 - ((up * up) >> 12))) >> 12, keep = most_(0, 256 - b.t * b.t * 4), p = clip((b.t - 16) * 4096 / 28, 0, 4096), back = (p * p) >> 12, whole = least((wide() >> 1) + 90, b.half + b.t * 60), crack = least(b.t, 12) * 150;
    for (int32_t x = 0; x < W_; x++) {
      const bool near = x < b.cut;
      const int32_t X = x * 64, all = near ? b.cut * 64 + OUT : 4032 + OUT - b.cut * 64, long_ = all - ((all * back) >> 12) - least(b.t, 10) * 24, q = near ? X + OUT : 4032 + OUT - X;
      if (q > long_) continue;
      fat[i][x] = (int16_t)least(whole, 24 + (((long_ - q) * 90) >> 8));  // it comes to a point
      const int32_t e = flat(near ? -OUT : 4032 + OUT), y = from_[i][x], u = q * 256 / all, v = (u * u) >> 8;
      h[x] = e + (((y == NONE ? 0 : y - e) * keep) >> 8) - ((lift * v) >> 8) + ((((sine(u * 170 - b.t * 3600) * crack) >> 14) * v) >> 8);
    }
    for (int32_t x = 0; x < W_; x++) if (h[x] != NONE) {
      const int32_t p = x && h[x - 1] != NONE ? x - 1 : x, n = x < W_ - 1 && h[x + 1] != NONE ? x + 1 : x;
      thin_[i][x] = across(n > p ? (h[n] - h[p]) * 4 / (n - p) : 0);
    }
    return;
  }
  const int32_t go = 4096 - 4096 * least(b.t, 8) / 8, head = 4096 - ((go * go) >> 12), r = b.off;
  const bool press = b.deep > 0 && b.t > 8;
  int32_t ml = 0, tl = 0, mr = 0, tr = 0;
  const auto tangent = [&](int32_t px, int32_t& m, int32_t& t) {  // from where it is tied to where it meets the ball
    const int32_t dx = mag(bx - px), dy = by - flat(px), D = most_(r * r + 4096, dx * dx + dy * dy), L = root(D - r * r), den = most_(4096, dx * L - dy * r);
    m = clip(((dy * L + dx * r) >> 6) / most_(1, den >> 14), -4000, 4000), t = (L * ((den >> 13) * 16384 / (D >> 13))) >> 14;
  };
  if (press) tangent(-OUT, ml, tl), tangent(4032 + OUT, mr, tr);
  const int16_t il = across(ml), ir = across(mr);
  const int32_t beat = sine(t_ * 3600 + i * 20000), left = flat(-OUT), right = flat(4032 + OUT);
  const auto hum = [&](int32_t q, int32_t all) { return (((sine(q * 65536 / most_(all, 64)) * shake) >> 14) * beat) >> 15; };  // they shiver when one goes
  for (int32_t x = 0; x < W_; x++) {
    const int32_t X = x * 64, far = (i & 1 ? 4032 - X : X) * 4096;
    int32_t end = 9999;
    if (head < 4096) { if (far > head * 4032) continue; end = (head * 4032 - far) >> 12; }
    fat[i][x] = (int16_t)round_(b.half, end);
    if (!press) h[x] = flat(X) + ((b.amp * sine((X + OUT) * 32768 / (4032 + 2 * OUT))) >> 14), thin_[i][x] = 256;
    else if (X < tl - OUT) h[x] = left + ((ml * (X + OUT)) >> 8) + hum(X + OUT, tl), thin_[i][x] = il;
    else if (X > 4032 + OUT - tr) h[x] = right + ((mr * (4032 + OUT - X)) >> 8) + hum(4032 + OUT - X, tr), thin_[i][x] = ir;
    else { const int32_t d = X - bx, v = most_(256, root(r * r - d * d)); h[x] = by + v, thin_[i][x] = across(d * 256 / v); }
  }
}

static void string_(int32_t i) {  // band i shoots in, in a colour nothing else on the panel has
  Band& b = band[i];
  int32_t tone = (int32_t)(esp_random() >> 29);
  for (bool again = true; again;) {
    again = tone == new_;
    for (const Band& o : band) if (o.on == 1 && o.tone == tone) again = true;
    if (again) tone = (tone + 1) & 7;
  }
  b.on = 1, b.t = 0, b.tone = tone, b.amp = b.va = b.deep = b.pale = 0, b.half = wide() >> 1, b.off = SIZE + i * (wide() + 6) + b.half;
}
static void snap(int32_t i) {  // and the ground behind it opens in its colour, from where it broke
  Band& b = band[i];
  const uint32_t r = esp_random();
  hang(i);
  for (int32_t x = 0; x < W_; x++) from_[i][x] = high[i][x];
  b.on = 2, b.t = 0, b.cut = 20 + (int32_t)(((r & 255) * 24) >> 8);
  old_ = new_, new_ = b.tone, open_ = 0, ox = b.cut * 64, oy = from_[i][b.cut] == NONE ? tied(i) : from_[i][b.cut];
  vx += (ox - MID) * -5, vy += KICK, shake = 240;
}
static void pop_() {  // one of those that are left
  int32_t left = 0;
  for (const Band& b : band) left += b.on == 1;
  if (!left) return;
  int32_t pick = ((int32_t)(esp_random() >> 24) * left) >> 8;
  for (int32_t i = 0; i < MOST; i++) if (band[i].on == 1 && !pick--) { snap(i); break; }
  wait_ = left == 2 ? 30 : most_(1, 200 / most_(1, n_ - 1) - 54) + (int32_t)(esp_random() >> 28);  // few of them hold on longer
}
static void enter(int32_t wait) { t_ = -12, by16 = -(SIZE + 2200) * 16, vy = 9000, wait_ = wait; }
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  const int32_t n = (many(want[1]) + 128) >> 8, w = wide();
  t_++, open_++, shake -= (shake + 15) >> 4;
  for (Band& b : band) if (b.on && ++b.t > 44 && b.on == 2) b.on = 0;
  if (n > n_ && t_ > 40) for (int32_t i = n_; i < n; i++) if (band[i].on != 1) string_(i);  // the second knob strings more of them, or takes them off
  if (n < n_ && open_ >= 24) for (int32_t i = n; i < n_; i++) if (band[i].on == 1) { snap(i); break; }
  bool more = false;
  for (int32_t i = n; i < MOST; i++) more |= band[i].on == 1;
  if (n > n_ || !more) n_ = n;
  if (t_ <= 40) for (int32_t i = 0; i < n; i++) if (t_ == i * 3 - 9 && band[i].on != 1) string_(i);
  // every band the ball pushes down pushes back, the more the further
  const int32_t heavy = k_[0] < 0 ? 256 + ((k_[0] * 166) >> 8) : 256 + ((k_[0] * 220) >> 8), lean = k_[2] * 10;
  int32_t sum = 0, off = SIZE, bound = 0, left = 0;
  for (const Band& b : band) left += b.on == 1;
  for (int32_t i = 0; i < MOST; i++) {
    Band& b = band[i];
    if (b.on != 1) continue;
    const int32_t thin = 256 - clip((b.deep - 512) * 200 / 4400, 0, 204), half = left == 1 && b.deep ? 56 : most_(56, (w * thin) >> 9), to = off + half;
    b.half += (half - b.half) >> (left == 1 ? 4 : 2), b.off += (to - b.off) >> 2, off += half * 2 + 6;
    const int32_t deep = (by16 >> 4) + ((b.off * (256 + ((lean * lean) >> 19))) >> 8) - tied(i) - slant(bx16 >> 4);
    if (b.t == 9) b.va = i & 1 ? 90 : -90;
    if (deep > 0 && b.t > 8) b.amp = deep, b.va = vy >> 4, bound++, sum += deep + deep * (deep >> 3) / 240;
    else {
      b.va -= (b.amp * 5) >> 6;
      const int32_t e = b.va >> 3;
      b.va -= e ? e : b.va > 0 ? 1 : 0, b.amp = clip(b.amp + b.va, -400, 400);
      if (b.amp * b.amp + b.va * b.va < 40) b.amp = 0;
    }
    b.deep = most_(0, deep), b.pale = clip(b.pale + (left == 1 ? 4 : -8), 0, 180);
  }
  if (left == 1 && wait_ < 40) shake = most_(shake, 300 - wait_ * 6);  // the last one trembles before it goes
  free_ = clip(free_ + (bound ? -7 : 40), 0, 90);
  const int32_t low = most_(0, (by16 >> 4) + SIZE - END);
  vy += PULL - sum * 32 / heavy - (bound ? low * 6 : 0);
  if (bound) vy -= vy >> (t_ < 60 ? 2 : vy < 0 || heavy > 300 ? 3 : 4);
  haste += (clip((mag(vy) - 1500) >> 4, 0, 110) - haste) >> 3;
  by16 += vy >> 4;
  vx += (MID * 16 + k_[2] * 50 - bx16) >> 6, vx -= vx >> 4, bx16 += vx >> 1;
  if (open_ >= 54 && ((tapped && t_ > 70) || --wait_ <= 0)) tapped = false, pop_();
  if (by16 > (H_ * 64 + SIZE) * 16) enter(120), tapped = false, vx = 0, bx16 = MID * 16 + k_[2] * 50;
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = v, sin_[512 + i] = sin_[1024 - i] = -v; }
  sin_[1024] = 0, sin_[1025] = sin_[1];
  for (Band& b : band) b = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
  acc = wait_ = n_ = t_ = vx = by16 = vy = new_ = old_ = ox = oy = shake = haste = free_ = 0, bx16 = MID * 16, open_ = 99, first = true, tapped = false;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&weightK, &bandsK, &leanK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it opens with the ball just landed
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    first = false, enter(100);
    for (int32_t i = 0; i < 72; i++) step();
  }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static uint32_t sky(uint32_t c) {  // what a colour turns to overhead: yellow goes to crimson, blue to navy
  const uint32_t r = c >> 16, g = (c >> 8) & 255, b = c & 255;
  return r > g ? ((r * 9 >> 4) << 16) | ((g >> 3) << 8) | ((b * 3 >> 3) + 110) : ((r >> 3) << 16) | ((g * 5 >> 4) << 8) | ((b * 3 >> 3) + 70);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint32_t* const paint = PAINT + least(LOOKS - 1, (k_[3] * 5) >> 8) * TONES;
  const int32_t bx = bx16 >> 4, by = by16 >> 4, late = most_(0, open_ - 8), ring = open_ < 32 ? open_ * 160 + late * late * 14 : WHOLE;  // how far the new ground has opened
  const uint32_t was = paint[old_], full = paint[new_], was_ = sky(was), full_ = sky(full);
  const bool opening = ring < WHOLE;
  const int32_t in = ring > 31 ? (ring - 31) * (ring - 31) : 0, out = (ring + 32) * (ring + 32), rim = (ring + 1) * (ring + 1);
  uint32_t before[H_], after[H_], above[2][231], ink[MOST], lit[MOST], dim[MOST], col[H_];
  for (int32_t i = 0; i <= 230; i++) above[0][i] = mix(full, full_, i), above[1][i] = mix(was, was_, i);  // the sky as the glass has it
  for (int32_t y = 0; y < H_; y++) { const int32_t f = clip(270 - (y * 90 >> 6), 70, 256); before[y] = mix(was, was_, f), after[y] = mix(full, full_, f); }
  for (int32_t i = 0; i < MOST; i++) hang(i), ink[i] = mix(paint[band[i].tone], WHITE_, band[i].on == 1 ? band[i].pale : 0), lit[i] = mix(ink[i], WHITE_, 30), dim[i] = mix(paint[band[i].tone], 0x300030, 30);
  for (int32_t x = 0; x < W_; x++) {
    const int32_t X = x * 64, rx = X - ox, d = X - bx, inner = CORE - d * d;
    int32_t hide0 = H_, hide1 = H_;  // the rows of this column that the ball covers for certain. Nothing behind it is drawn there
    if (inner >= 0) { const int32_t h = root(inner); hide0 = clip((by - h + 63) >> 6, 0, H_), hide1 = clip(((by + h) >> 6) + 1, hide0, H_); }
    const auto ground = [&](int32_t y0, int32_t y1) {
      if (!opening) { for (int32_t y = y0; y < y1; y++) col[y] = after[y]; return; }
      for (int32_t y = y0; y < y1; y++) {
        const int32_t ry = y * 64 - oy, n = rx * rx + ry * ry;
        col[y] = n < in ? after[y] : n >= out ? before[y] : mix(before[y], after[y], clip(ring - root(n) + 32, 0, 64) * 4);
      }
    };
    ground(0, hide0), ground(hide1, H_);
    const auto lay = [&](int32_t i, int32_t from, int32_t to) {  // the part of band i between two rows
      const int32_t Y = high[i][x], c = thin_[i][x], half = fat[i][x], tall = (half + 32) * 256 / c;
      const int32_t y0 = most_(from, (Y - tall + 63) >> 6), y1 = least(to - 1, (Y + tall) >> 6);
      for (int32_t y = y0; y <= y1; y++) {
        const int32_t p = ((y * 64 - Y) * c) >> 8, v = clip(half + 32 - mag(p), 0, 64) * 4;
        uint32_t tone = ink[i];
        if (half > 100) {
          const int32_t a = clip(p - half + 128, 0, 64) * 4, b = clip(72 - mag(p + (half >> 1)), 0, 64) * 4;
          if (a) tone = mix(tone, dim[i], a);
          if (b) tone = mix(tone, lit[i], b);
        }
        col[y] = v == 256 ? tone : mix(col[y], tone, v);
      }
    };
    for (int32_t i = 0; i < MOST; i++) if (band[i].on == 1 && high[i][x] != NONE) lay(i, 0, hide0), lay(i, hide1, H_);
    for (int32_t i = 0; i < MOST; i++) if (band[i].on == 2 && high[i][x] != NONE) lay(i, 0, hide0), lay(i, hide1, H_);  // a loose one goes by behind the ball
    if (mag(d) < SIZE + 32) {
      // glass: what lies behind it upside down, the further out from its middle the further off, and dark along the edge
      const int32_t SX = clip(bx - ((d * 400) >> 8), 0, 4032), sx = SX >> 6, qx = (SX - ox) * (SX - ox), a = d + 630;
      int32_t seen = 0, sh[MOST], sc[MOST], sf[MOST];
      uint32_t si[MOST];
      for (int32_t i = 0; i < MOST; i++) if (band[i].on == 1 && high[i][sx] != NONE) sh[seen] = high[i][sx], sc[seen] = thin_[i][sx], sf[seen] = fat[i][sx] + 40, si[seen++] = ink[i];
      for (int32_t y = most_(0, (by - SIZE) >> 6), y1 = least(H_ - 1, (by + SIZE + 63) >> 6); y <= y1; y++) {
        const int32_t e = y * 64 - by, n = d * d + e * e, v = clip(((RIM - n) * 5) >> 12, 0, 256);  // n is how far from the middle, squared, and so are the rest of them. There is no root to take
        if (!v) continue;
        const int32_t Y = by + LOOK_ - ((e * (480 + (n >> 13))) >> 8);
        const bool old = opening && qx + (Y - oy) * (Y - oy) >= rim;
        const uint32_t air = old ? was : full;  // the ground there, before the bands
        uint32_t tone = above[old][clip(110 - (Y >> 5), 0, 230)];
        for (int32_t i = 0; i < seen; i++) {
          const int32_t f = sf[i] - mag(((Y - sh[i]) * sc[i]) >> 8);
          if (f >= 64) tone = si[i];
          else if (f > 0) tone = mix(tone, si[i], f * 4);
        }
        if (haste) tone = mix(tone, air, haste);
        if (n > 1180 * 1180) { const int32_t shade = least((n - 1180 * 1180) >> 12, 256); tone = mix(tone, EDGE, least((shade * shade) >> 8, 235 - haste)); }
        if (e > 0) {  // light gathers at the bottom of it
          const int32_t low = clip((d * d + (e + 430) * (e + 430) - 1500 * 1500) >> 11, 0, 150);
          if (low) tone = mix(tone, WHITE_, ((low - clip((n - 1360 * 1360) >> 10, 0, low)) * (200 - haste)) >> 8);
        }
        const int32_t b = e + 780, w = (a * 3 - b * 2) >> 2, l = (a * 2 + b * 3) >> 2, g = 390 * 390 - w * w - l * l * 5;
        if (g > 0) tone = mix(tone, WHITE_, least(g >> 7, 256));
        if (free_) tone = mix(tone, air, free_);
        col[y] = v == 256 ? tone : mix(col[y], tone, v);
      }
    }
    for (int32_t y = 0; y < H_; y++) PFCanvas::setPixel(x, y, (uint8_t)(col[y] >> 16), (uint8_t)(col[y] >> 8), (uint8_t)col[y]);
  }
  PFCanvas::present();
}
}  // namespace HangingByAThread
