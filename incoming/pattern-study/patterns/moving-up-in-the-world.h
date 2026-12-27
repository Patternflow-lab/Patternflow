// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Moving Up in the World
// Author:  patternflow-lab
// Lineage: Jenga, where a block is drawn out of the middle and laid on the top, and the ceramic totems Ettore Sottsass piled up out of fat coloured rounds. Pattern round 740
// Twin:    incoming/pattern-study/patterns/moving-up-in-the-world.js (the JavaScript is the source of truth)
//
// The device's copy of Moving Up in the World, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 6 ms a frame where the knobs open and 9 ms with the thinnest
// boards. A column of the panel is four slices, and each goes down the pile from
// the top slab. A slice only writes where one colour stops and the next begins,
// and the column is added up once at the end. What is covered is kept as a short
// list of stretches, and the shadow on the wall is that same list, moved over.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it. Only the sine table needs 64 bits.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MovingUpInTheWorld {
const char* NAME = "Moving Up in the World";
const char* const KNOB_LABELS[4] = {"Crooked", "Slabs", "Waist", "Paint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, SUB = 4, N_ = 32, TURN = 262144;  // a tick is in microseconds, 60 a second; slices to an LED, slabs kept, and a full turn
constexpr int32_t REST = 21 * 16, SHIFT = 9 * SUB, FALL = 15 * 16, CUTS = N_ + 4;  // where the top of the pile is, 16ths of an LED, how far aside its shadow falls, slices, and how far down
constexpr int32_t TINTS = 5, SET = 2 + TINTS * 3;
constexpr uint32_t PAINT[SET * 5] = {  // the ground, the ground in shade, then the top, the light side and the dark side of five slabs
  0x80d4ff, 0x2472bc, 0xfff090, 0xffd02c, 0xc07016, 0xffffff, 0xfff0e8, 0x98a4f0, 0xff9c88, 0xff5c4c, 0x9a1d40, 0x5868dc, 0x2838b0, 0x13165a, 0xffb8dc, 0xff80b8, 0xa33073,
  0xffcc3c, 0xcd8318, 0xffa0c8, 0xff5c9c, 0x9a1d63, 0xffffff, 0xfff0e0, 0xc890e8, 0x7098ff, 0x2c54f4, 0x162383, 0xff9068, 0xff4a2c, 0x901630, 0x8cf4d0, 0x2cc8a0, 0x0a636a,
  0xff94bc, 0xc34376, 0xff8470, 0xf03030, 0x800d36, 0xfffce8, 0xffecc0, 0xe48c68, 0xa070ff, 0x6c30e0, 0x30107a, 0xffc070, 0xff9020, 0xa63a13, 0x70ecdc, 0x18b8b0, 0x06566a,
  0x64e0b4, 0x18907c, 0xb080ff, 0x7838ec, 0x36137d, 0xfff48c, 0xffdc30, 0xc07a16, 0xffffff, 0xf8fff0, 0x74c0dc, 0xffa060, 0xff6c1c, 0x9d2610, 0xff90c8, 0xff3c90, 0x90105a,
  0x7850f4, 0x401b9e, 0xffb060, 0xff8020, 0xa6301a, 0xffa8d8, 0xff64ac, 0x9a206d, 0x90f0ff, 0x30c8f4, 0x10609a, 0xfff490, 0xffdc34, 0xc07316, 0xffffff, 0xfff0ec, 0xb888f0,
};
constexpr int32_t PAUSE[8] = {22, 34, 13, 26, 46, 13, 22, 30};  // how long after the nudge it is before a slab goes, ticks
constexpr int32_t APART = 80 * 540;  // how far one turn has to have gone before the next goes after it

float crookedK = 0.0f, slabsK = 2.0f, waistK = 0.0f, paintK = 0.06f;  // where the Lab opens them

struct Slab { int32_t x0, x1, xn, xf, zl, zn, zf, ln, nr, lf, fr, y, gap; uint32_t top, left, right, dark; };  // where its corners are, 64ths of an LED, how its edges slope, its top at the back and its colours
struct Cuts { int32_t n; int16_t a[CUTS], b[CUTS]; };
static Slab list_[N_ + 1];
static Cuts cut, past[SHIFT + 1];
static uint32_t seed = 0, RB[H_ + 2], G_[H_ + 2];
static int32_t k_[4], want[4], sin_[1026], tint[N_], ang[N_], spin[N_], aim[N_], off[N_], slip[N_], lie[N_], up[N_], vel[N_], seen[N_], wave[8];
static int32_t acc = 0, next_ = 0, serial = 0, held = 0, late = 0, wait_ = 0, tapped = 0, calm = 0, luck = 3, from_ = 0, to_ = 0, age_ = 0, side_ = 0, count = 0, set_ = 0, wet = 0, wide = 256, coil = 0;
static struct { int32_t on, at, far, speed, age, ang, tint, way, off, pause; } fly;  // the one that is out: under which slab it was, how far it has gone, and the way it goes
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static uint32_t roll() {
  uint32_t h = seed = seed * 1664525u + 1013904223u;
  h ^= h >> 15, h *= 0x2c1b3c6du;
  return h ^ (h >> 13);
}
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 8) & 1023; return sin_[i] + (((sin_[i + 1] - sin_[i]) * (a & 255)) >> 8); }
static inline int32_t thick() { return k_[1] < 512 ? 4352 - k_[1] * 3 : 2816 - (((k_[1] - 512) * 5) >> 1); }  // of a slab, 256ths of an LED
static int32_t tintFor(int32_t a, int32_t b) {
  int32_t t = (int32_t)(roll() % (uint32_t)TINTS);
  while (t == a || t == b) t = (t + 1) % TINTS;
  return t;
}
static inline int32_t turned(int32_t a, uint32_t r) { const int32_t p = a & 0xffff; return (p < 32768 ? 37000 : 13500) + (int32_t)((r >> 9) % 15000u) - p; }  // to another way to lie, never square to the eye
static void down(int32_t* v, int32_t m) { for (int32_t i = m; i > 0; i--) v[i] = v[i - 1]; }
static void pull() {  // one from the middle is drawn out, and will come back down on the top
  const int32_t T = thick(), lo = clip(6144 / T, 1, N_ - 4), many = most(1, 16896 / T);
  const uint32_t r = roll();
  int32_t m = lo + (int32_t)(r & 255u) % many;
  for (int32_t i = 0; i < many; i++) {  // two of a colour never end up touching
    const int32_t j = lo + ((int32_t)(r & 255u) + i) % many;
    if (tint[j - 1] != tint[j + 1] && tint[j] != tint[0]) { m = j; break; }
  }
  const int32_t a = ang[m];
  int32_t best = 0, top = -1000000000;
  for (int32_t q = 0; q < 4; q++) {  // the side it goes out by, across and toward the eye
    const int32_t g = a + 32768 + q * 65536, c = sine(g + TURN / 4), v = (c < 0 ? -c : c) + (sine(g) >> 1);
    if (v > top) top = v, best = g;
  }
  fly.on = 1, fly.at = m, fly.far = fly.speed = fly.age = 0, fly.ang = a, fly.tint = tint[m], fly.way = best, fly.off = off[m], fly.pause = PAUSE[(r >> 5) & 7u];
  down(tint, m), down(ang, m), down(spin, m), down(aim, m), down(off, m), down(slip, m), down(lie, m), down(up, m), down(vel, m), down(seen, m);
  for (int32_t i = 1; i <= m; i++) up[i] += T;
  for (int32_t i = 1; i < N_; i++) { const int32_t w = aim[i] & -TURN; aim[i] -= w, ang[i] -= w; }  // whole turns are let go of
  const int32_t by = turned(aim[1], r) - (r & 0x10000000u ? 65536 : 0);
  tint[0] = fly.tint, aim[0] = aim[1] + by, ang[0] = aim[0] + (by > 0 ? 9000 : -9000), spin[0] = 0, up[0] = 44 * 256, vel[0] = 0;
  lie[0] = off[0] = (lie[1] > 0 ? -1 : 1) * (320 + (int32_t)((r >> 14) & 255u)), slip[0] = 0;  // it comes down well over to one side
  held = m, late = wait_ = 1;
}
static void passOn(int32_t i) {
  wave[++serial & 7] = 0;
  for (; i >= 0; i--) seen[i] = serial;
}  // from slab i down, one after another
static void topple() {  // the top few go over the side they hang out on
  const int32_t n = clip(8704 / thick(), 2, 4);
  from_ = wait_, to_ = from_ + n - 1, age_ = 1, side_ = lie[from_] > 0 ? 1 : -1, next_ = most(next_, 100), calm = 135, luck = 3 + (int32_t)(roll() & 1u);
}
static void tumble() {  // and hurry back in from the other side, the lowest first
  if (++age_ == 36) {
    const uint32_t r = roll();
    const int32_t by = turned(aim[to_ + 1], r);
    for (int32_t i = from_; i <= to_; i++) aim[i] = aim[to_ + 1] + by, ang[i] = aim[i] - side_ * 30000, lie[i] = -side_ * (320 + (int32_t)((r >> 14) & 255u)), off[i] = -side_ * 6400, vel[i] = spin[i] = slip[i] = 0;
  } else if (age_ < 36) for (int32_t i = from_; i <= to_; i++) off[i] += side_ * age_ * (10 + (to_ - i) * 5), up[i] -= most(0, age_ - 10) * 22, ang[i] += side_ * (1200 + (to_ - i) * 500);
  if (age_ == 50) passOn(to_);
  for (int32_t i = from_; i <= to_; i++) if (age_ == 36 + (to_ - i) * 9) up[i] = up[i + 1];
  if (age_ > 50 && age_ >= 36 + (to_ - from_) * 9) age_ = 0;
}
static inline bool away(int32_t i) { return age_ && i >= from_ && i <= to_ && age_ < 36 + (to_ - i) * 9; }
static void step() {
  const int32_t T = thick();
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  if (fly.on) {  // a nudge, a wait, and out
    fly.age++;
    if (fly.age < 14) fly.far += (14 - fly.age) * 20; else if (fly.age > fly.pause) fly.speed += 34, fly.far += fly.speed;
    if (fly.far > 48 * 256) held = 0;
    if (fly.far > 64 * 256 && wave[serial & 7] > APART) late = 0;
    if (fly.far > 130 * 256 && !late) fly.on = 0;
    fly.far = least(fly.far, 131 * 256);
  }
  if (age_) tumble();
  if (--calm <= 0 && !age_ && (!wait_ || late) && (tapped || (luck <= 0 && next_ < 40))) tapped = 0, topple();
  if (--next_ <= 0 && !wait_ && !age_) pull(), luck--, next_ = 104 + (int32_t)(roll() & 47u);
  for (int32_t i = N_ - 2; i >= 0; i--) {  // every slab falls until it lies on the one under it
    if (!i && late) break;
    if (away(i)) continue;
    const int32_t rest = up[i + 1] + (i && i == held ? T : 0);
    vel[i] -= 42, up[i] += vel[i];
    if (up[i] < rest) {
      if (!i && wait_) wait_ = 0, passOn(0);  // it is down, and the rest turn to lie as it does
      up[i] = rest, vel[i] = vel[i] < -200 ? -vel[i] >> 2 : most(0, vel[i + 1]);
    }
  }
  for (int32_t j = 7; j >= 0; j--) {  // oldest first
    const int32_t q = serial - j, w = q & 7;
    if (q < 1) continue;
    wave[w] = least(wave[w] + 540, 160000);
    for (int32_t i = 1; i < N_; i++) if (seen[i] < q && i * T - up[i] < wave[w]) seen[i] = q, aim[i] += ((aim[i - 1] - aim[i] + TURN / 4) & (TURN / 2 - 1)) - TURN / 4, lie[i] = lie[i - 1];
  }
  for (int32_t i = 0; i < N_; i++) if (!away(i)) spin[i] += ((aim[i] - ang[i]) * 9 - spin[i] * 46) >> 8, ang[i] += spin[i], slip[i] += ((lie[i] - off[i]) * 9 - slip[i] * 52) >> 8, off[i] += slip[i];
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) { const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 65536) / (327680 - v)); sin_[i] = q, sin_[i + 512] = -q; }  // Bhaskara's sine, Q14, 1024 to a turn
  sin_[1025] = sin_[1];
  memset(tint, 0, sizeof(tint)), memset(ang, 0, sizeof(ang)), memset(spin, 0, sizeof(spin)), memset(aim, 0, sizeof(aim)), memset(off, 0, sizeof(off)), memset(slip, 0, sizeof(slip)), memset(lie, 0, sizeof(lie)), memset(up, 0, sizeof(up)), memset(vel, 0, sizeof(vel)), memset(seen, 0, sizeof(seen)), memset(&fly, 0, sizeof(fly));
  for (int32_t i = 0; i < 8; i++) wave[i] = 160000;
  acc = next_ = serial = held = late = wait_ = tapped = calm = from_ = to_ = age_ = side_ = 0, luck = 3, first = true;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&crookedK, &slabsK, &waistK, &paintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false, seed = esp_random(), next_ = 4;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = N_ - 1; i >= 0; i--) tint[i] = tintFor(i < N_ - 1 ? tint[i + 1] : 9, i < N_ - 2 ? tint[i + 2] : 9), ang[i] = aim[i] = 18000;
    for (int32_t i = 0; i < 64; i++) step();  // it opens with a slab on its way down
  }
  if (input.btnPressed[0]) tapped = 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static uint32_t shade(int32_t m, uint32_t o, uint32_t u) {  // a side, by the way it faces, between its light colour and its dark one
  const int32_t e = clip(((m * 160) >> 10) + 128, 0, 256);
  uint32_t v = 0;
  for (int32_t q = 16; q >= 0; q -= 8) { const int32_t g = (int32_t)((u >> q) & 255u); v = (v << 8) | (uint32_t)(g + ((((int32_t)((o >> q) & 255u) - g) * e) >> 8)); }
  return v;
}
static void put(int32_t h, int32_t x, int32_t z, int32_t angle, int32_t colour, int32_t gap) {  // a slab h under the top of the pile, 256ths of an LED
  if (h > 34000) return;
  Slab& b = list_[count];
  const int32_t t = clip(h >> 4, 0, 1792), turn = t * 150 + TURN / 2, a = angle + ((t * most(0, k_[0])) >> 8) * 60;
  const int32_t e = (t - 920) * 256 / 920, waist = 1080 + ((e * e * 620) >> 16), edge_ = k_[2] < 0 ? 520 + ((t * 1200) >> 10) : most(460, 1800 - ((t * 2500) >> 10));
  const int32_t R = ((waist + (((least(edge_, 1800) - waist) * (k_[2] < 0 ? -k_[2] : k_[2])) >> 8)) * wide) >> 8;  // from the middle to a corner, 64ths of an LED
  const int32_t c = (R * sine(a + TURN / 4)) >> 14, d = (R * sine(a)) >> 14, X[4] = {c, -d, -c, d}, Z[4] = {d, c, -d, -c}, mid = 2048 + x + (((940 - t) * least(0, k_[0]) * 5) >> 10) + ((coil * sine(turn)) >> 14), near_ = z + ((coil * sine(turn + TURN / 4)) >> 14);
  int32_t l = 0, r = 0;
  for (int32_t i = 1; i < 4; i++) { if (X[i] < X[l]) l = i; if (X[i] > X[r]) r = i; }
  int32_t n = (l + 1) & 3, f = (l + 3) & 3;
  if (n == r) n = (l + 2) & 3;
  if (f == r) f = (l + 2) & 3;
  if (n == f) n = (l + 1) & 3, f = (l + 3) & 3;
  if (Z[n] < Z[f]) { const int32_t o = n; n = f, f = o; }  // z grows toward the eye
  const auto slope = [&](int32_t p, int32_t q) { return ((Z[q] - Z[p]) * 1024) / most(8, X[q] - X[p]); };
  b.x0 = X[l] + mid, b.x1 = X[r] + mid, b.xn = X[n] + mid, b.xf = X[f] + mid, b.zl = Z[l] + near_, b.zn = Z[n] + near_, b.zf = Z[f] + near_;
  b.ln = slope(l, n), b.nr = slope(n, r), b.lf = slope(l, f), b.fr = slope(f, r), b.y = REST + (h >> 4), b.gap = gap >> 4;
  const uint32_t* const at = PAINT + ((t >> 4) + 21 < wet ? set_ + 1 : set_) * SET + 2 + colour * 3;
  b.top = at[0], b.left = shade(-b.ln, at[1], at[2]), b.right = shade(-b.nr, at[1], at[2]), b.dark = at[2], count++;
}
static inline void edge(int32_t y, uint32_t rb, uint32_t g) {  // from y down there is this much more of a colour. The column is added up at the end
  const int32_t v = y >> 4;
  const uint32_t f = (uint32_t)(y & 15), e = 16 - f;
  RB[v] += rb * e, RB[v + 1] += rb * f, G_[v] += g * e, G_[v + 1] += g * f;
}
static inline void span(int32_t a, int32_t b, uint32_t rgb) {  // one slice of a column from a down to b
  if (a < 0) a = 0;
  if (b > H_ * 16) b = H_ * 16;
  if (b <= a) return;
  const uint32_t rb = rgb & 0xff00ff, g = (rgb >> 8) & 255u;
  edge(a, rb, g), edge(b, 0u - rb, 0u - g);
}
static void paint(int32_t a, int32_t b, uint32_t rgb) {  // as much of it as nothing nearer hides
  for (int32_t j = 0; j < cut.n && a < b; j++) {
    if (cut.b[j] <= a) continue;
    if (cut.a[j] >= b) break;
    if (cut.a[j] > a) span(a, cut.a[j], rgb);
    a = cut.b[j];
  }
  if (a < b) span(a, b, rgb);
}
static void cover(int32_t a, int32_t b) {
  int32_t i = 0;
  while (i < cut.n && cut.b[i] < a) i++;
  int32_t j = i;
  while (j < cut.n && cut.a[j] <= b) a = least(a, cut.a[j]), b = most(b, cut.b[j]), j++;
  if (j == i) { for (int32_t q = cut.n; q > i; q--) cut.a[q] = cut.a[q - 1], cut.b[q] = cut.b[q - 1]; cut.n++; }
  else if (j > i + 1) { for (int32_t q = j; q < cut.n; q++) cut.a[q - (j - i - 1)] = cut.a[q], cut.b[q - (j - i - 1)] = cut.b[q]; cut.n -= j - i - 1; }
  cut.a[i] = (int16_t)a, cut.b[i] = (int16_t)b;
}
static void ground(int32_t a, int32_t b, int32_t dark) {
  const int32_t m = wet * 16;
  if (m > a) paint(a, least(b, m), PAINT[(set_ + 1) * SET + dark]);
  if (b > m) paint(most(a, m), b, PAINT[set_ * SET + dark]);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t T = thick(), high = T >> 4, t4 = k_[3] * 4;
  set_ = least(3, t4 >> 8), wet = clip(((t4 - set_ * 256 - 72) * H_) / 112, 0, H_), count = 0;  // the new paint has run down this far
  wide = k_[1] < 512 ? 190 + ((k_[1] * 33) >> 8) : 256 + (((k_[1] - 512) * 15) >> 8);  // a fat slab is narrower
  coil = ((k_[0] + 256) * (k_[0] + 768)) >> 9;  // how far each is from the middle, 64ths of an LED
  for (int32_t i = late; i < N_; i++) {
    put(i * T - up[i], off[i], 0, ang[i], tint[i], i ? up[i - 1] - up[i] : 0);
    if (fly.on && fly.at == i) put(i * T, fly.off + ((fly.far * sine(fly.way + TURN / 4)) >> 16), (fly.far * sine(fly.way)) >> 16, fly.ang, fly.tint, 60);
  }
  for (Cuts& p : past) p.n = 0;
  for (int32_t i = 0; i < W_ * SUB; i++) {
    if (!(i & (SUB - 1))) memset(RB, 0, sizeof(RB)), memset(G_, 0, sizeof(G_));
    const int32_t x = i * 16 + 8;
    int32_t over = 0;
    cut.n = 0;
    for (int32_t j = 0; j < count; j++) {
      const Slab& b = list_[j];
      if (x < b.x0 || x >= b.x1) continue;
      const int32_t zn = x < b.xn ? b.zl + ((b.ln * (x - b.x0)) >> 10) : b.zn + ((b.nr * (x - b.xn)) >> 10), zf = x < b.xf ? b.zl + ((b.lf * (x - b.x0)) >> 10) : b.zf + ((b.fr * (x - b.xf)) >> 10);
      const int32_t top = b.y + ((zf * 108) >> 10), near_ = b.y + ((zn * 108) >> 10), bot = near_ + high + 1;
      if (cut.n == 1 && top >= cut.a[0] && top <= cut.b[0]) {  // it goes on from where the last one ended, as nearly all of them do
        int32_t y = cut.b[0];
        if (near_ > y) {
          if (over && b.gap < 200) {
            const int32_t p = least(most(over, top), near_), q = least(over + b.gap + 34, near_);
            if (p > y) span(y, p, b.top), y = p;
            if (q > y) span(y, q, b.dark), y = q;
          }
          if (near_ > y) span(y, near_, b.top), y = near_;
        }
        if (bot > y) span(y, bot, x < b.xn ? b.left : b.right), y = bot;
        cut.b[0] = (int16_t)y, over = bot - 1;
        if (y >= H_ * 16 && cut.a[0] <= 0) break;
        continue;
      }
      if (over && b.gap < 200) { const int32_t p = clip(over, top, near_), q = clip(over + b.gap + 34, top, near_); paint(top, p, b.top), paint(p, q, b.dark), paint(q, near_, b.top); } else paint(top, near_, b.top);
      paint(near_, bot, x < b.xn ? b.left : b.right), cover(top, bot), over = bot - 1;
      if (cut.n == 1 && cut.a[0] <= 0 && cut.b[0] >= H_ * 16) break;
    }
    Cuts &now = past[i % (SHIFT + 1)], &then = past[(i + 1) % (SHIFT + 1)];
    now.n = cut.n;
    for (int32_t j = 0; j < cut.n; j++) now.a[j] = cut.a[j], now.b[j] = cut.b[j];
    for (int32_t j = 0; j < then.n; j++) ground(then.a[j] + FALL, then.b[j] + FALL, 1), cover(then.a[j] + FALL, then.b[j] + FALL);  // what stood there throws its shape here
    ground(0, H_ * 16, 0);
    if ((i & (SUB - 1)) == SUB - 1) {
      uint32_t rb = 0, g = 0;
      for (int32_t v = 0, c = i >> 2; v < H_; v++) rb += RB[v], g += G_[v], PFCanvas::setPixel(c, v, (uint8_t)(rb >> 22), (uint8_t)(g >> 6), (uint8_t)(rb >> 6));
    }
  }
  PFCanvas::present();
}
}  // namespace MovingUpInTheWorld
